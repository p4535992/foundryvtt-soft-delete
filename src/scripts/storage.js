/**
 * Read, verify and replace eligible local files through Foundry.
 * @module
 */

import { translationKey } from "./constants.js";
import {
  fileInfo,
  matchesHeader,
  nameOf,
  needsName,
  parent,
  placeholder,
  ROOTS,
  safePath,
  SMALL_FILE_LIMIT,
} from "./media.js";

function requireCheck(ok, key = "Blocked") {
  if (!ok) throw Object.assign(new Error(game.i18n.localize(translationKey(key))), { code: key });
}

/** Check whether the current user holds the full Game Master role. */
export function isGM() {
  return game.user?.isGM && game.user.role === CONST.USER_ROLES.GAMEMASTER;
}

/** Reject the operation if the active account lacks the Game Master role. */
export function requireGM() {
  requireCheck(isGM(), "GMOnly");
}

// Use only the core data source. No picker instance, path input, favorites,
// other storage providers or last-browsed directory can change the root.
/** Browse a local directory and group safe direct children by upload eligibility. */
export async function list(folder) {
  requireGM();
  requireCheck(safePath(folder));
  const result = await foundry.applications.apps.FilePicker.browse("data", folder);
  requireCheck(result && !result.error && (!result.source || result.source === "data"), "ReadError");
  const target = result.target?.replace(/\/$/, "");
  requireCheck(safePath(target, true) === folder, "ReadError");
  requireCheck(Array.isArray(result.dirs) && Array.isArray(result.files), "ReadError");

  function children(entries, directories) {
    const paths = entries.map((entry) => {
      if (typeof entry !== "string") return null;
      return safePath(directories ? entry.replace(/\/$/, "") : entry, true);
    });
    return [...new Set(paths.filter((path) => path && parent(path) === folder))].sort((a, b) =>
      a.localeCompare(b, game.i18n.lang, { numeric: true }),
    );
  }
  const files = ROOTS.includes(folder) ? [] : children(result.files, false);
  return {
    folders: children(result.dirs, true),
    files: files.filter(fileInfo),
    unsupported: files.filter((path) => !fileInfo(path)),
    writable: result.canUpload !== false,
  };
}

// A copied chat link is a navigation hint only. Check the original segments
// before URL normalization, then use a matching directory entry from Foundry.
/** Resolve a path or a copied local link against the Foundry directory listing. */
export async function locate(input) {
  requireGM();
  requireCheck(typeof input === "string");
  let raw = input.trim().split(/[?#]/, 1)[0].replace(/\/$/, "");
  const { origin, href } = window.location;
  if (raw.startsWith(origin + "/")) raw = raw.slice(origin.length);
  if (raw.startsWith("/")) {
    for (const root of ROOTS) {
      const base = new URL(foundry.utils.getRoute(root), href);
      if (base.origin !== origin || !base.pathname.endsWith("/" + root)) continue;
      if (raw === base.pathname || raw.startsWith(base.pathname + "/")) {
        raw = root + raw.slice(base.pathname.length);
        break;
      }
    }
  }
  const path = safePath(raw, true);
  requireCheck(path, "InvalidLink");
  if (ROOTS.includes(path)) return { folder: path };
  const folder = parent(path);
  const listing = await list(folder);
  if (listing.folders.includes(path)) return { folder: path };
  requireCheck(listing.files.includes(path) || listing.unsupported.includes(path), "NotFound");
  return { folder, match: path, listing };
}

function route(path) {
  requireCheck(safePath(path) && path.split("/").length >= 3);
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  const url = new URL(foundry.utils.getRoute(encoded), window.location.href);
  const pathname = decodeURIComponent(url.pathname);
  requireCheck(url.origin === window.location.origin && !url.search && !url.hash);
  requireCheck(pathname.endsWith("/" + path) && !pathname.split("/").some((part) => /^systems$/i.test(part)));
  return url.href;
}

function equal(a, b) {
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}

function isReplacement(sample, bytes) {
  return sample.size === bytes.length && equal(sample.bytes, bytes);
}

// Bound the read even when the host ignores Range. Do not follow redirects.
async function sample(path) {
  requireGM();
  requireCheck(fileInfo(path));
  const response = await fetch(route(path), {
    cache: "no-store",
    mode: "same-origin",
    redirect: "error",
    headers: { Range: "bytes=0-4095" },
  });
  requireCheck(response.ok && response.body, "ReadError");
  const bytes = await readPrefix(response, 4096);
  const length = bytes.length;
  const headers = response.headers;
  const range = headers.get("content-range");
  const size =
    response.status === 206
      ? Number(range?.match(/^bytes 0-\d+\/(\d+)$/i)?.[1])
      : length < 4096
        ? length
        : contentLength(response);
  if (response.status === 206) requireCheck(size >= length && length > 0, "ReadError");
  const stamp = [headers.get("etag"), headers.get("last-modified"), size].join("|");
  return { bytes, size, stamp };
}

async function readPrefix(response, limit) {
  const reader = response.body.getReader();
  const buffer = new Uint8Array(limit);
  let length = 0;
  try {
    while (length < buffer.length) {
      const { value, done } = await reader.read();
      if (done) break;
      const chunk = value.subarray(0, buffer.length - length);
      buffer.set(chunk, length);
      length += chunk.length;
    }
  } finally {
    await reader.cancel();
  }
  return buffer.subarray(0, length);
}

function contentLength(response) {
  const size = response.headers.get("content-length");
  const encoding = response.headers.get("content-encoding");
  if (encoding && encoding !== "identity") return null;
  return /^\d+$/.test(size) ? Number(size) : null;
}

// Only inspect entries already visible in the user's local picker. No upload
// rights are needed to measure a file. An unknown size must keep the row visible.
/** Read a file size with a bounded fallback, returning null when the size is uncertain. */
export async function fileSize(path, signal) {
  const url = route(path);
  const options = { cache: "no-store", mode: "same-origin", redirect: "error", signal };
  const head = await fetch(url, { ...options, method: "HEAD" });
  if (head.status === 200) {
    const size = contentLength(head);
    if (size !== null) return size;
  } else if (![405, 501].includes(head.status)) return null;

  const response = await fetch(url, { ...options, headers: { Range: "bytes=0-" + (SMALL_FILE_LIMIT - 1) } });
  if (response.status === 416 && response.headers.get("content-range") === "bytes */0") return 0;
  if (!response.ok || !response.body) return null;
  if (response.status === 206) {
    const range = response.headers.get("content-range");
    await response.body.cancel();
    const total = range?.match(/^bytes 0-\d+\/(\d+)$/i)?.[1];
    return total ? Number(total) : null;
  }
  if (response.status !== 200) return null;
  const prefix = await readPrefix(response, SMALL_FILE_LIMIT);
  return prefix.length < SMALL_FILE_LIMIT ? prefix.length : null;
}

// Keep long directories responsive and cancel pending work on navigation.
/** Probe visible rows in small batches until the picker leaves the directory. */
export async function measureFiles(entries, signal, report) {
  let index = 0;
  async function worker() {
    while (!signal.aborted && index < entries.length) {
      const entry = entries[index++];
      let size = entry.size;
      if (!Number.isSafeInteger(size) || size < 0) {
        try {
          size = await fileSize(entry.path, signal);
        } catch {
          size = null;
        }
      }
      if (!signal.aborted && size !== null) report(entry, size);
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, entries.length) }, worker));
}

// Moves require complete reads. A missing destination must be absent from
// both the directory listing and the server, including hidden names.
async function readWhole(path, missing = false) {
  requireGM();
  requireCheck(fileInfo(path));
  const response = await fetch(route(path), { cache: "no-store", mode: "same-origin", redirect: "error" });
  if (missing) {
    await response.body?.cancel();
    requireCheck(response.status === 404, "DestinationChanged");
    return null;
  }
  requireCheck(response.status === 200 && response.body && !response.headers.has("content-range"), "ReadError");
  const bytes = new Uint8Array(await response.arrayBuffer());
  const size = contentLength(response);
  requireCheck(size === null || bytes.length === size, "ReadError");
  return bytes;
}

// Keep small review tokens even for large batches. Plain HTTP hosts without
// Web Crypto retain the original bytes until the review finishes.
async function fingerprint(bytes) {
  if (!globalThis.crypto?.subtle) return bytes;
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}

async function destinationState(path) {
  const listing = await list(parent(path));
  requireCheck(listing.writable, "NotWritable");
  const entries = [...listing.folders, ...listing.files, ...listing.unsupported];
  const matches = entries.filter((entry) => entry.toLowerCase() === path.toLowerCase());
  if (!matches.length) return readWhole(path, true);
  requireCheck(matches.length === 1 && listing.files.includes(path), "DestinationChanged");
  const bytes = await readWhole(path);
  return { size: bytes.length, marker: equal(bytes, placeholder()), fingerprint: await fingerprint(bytes) };
}

async function checkFile(path, type, failure = "Changed") {
  requireGM();
  requireCheck(fileInfo(path)?.type === type);
  const current = await list(parent(path));
  requireCheck(current.writable && current.files.includes(path), failure);
}

// A one-use ticket binds the review to both paths and their observed contents.
const pending = new WeakMap();
/** Create a single-use review ticket for deletion or a move to an existing folder. */
export async function prepare(path, folder = null) {
  requireGM();
  const info = fileInfo(path);
  requireCheck(info);
  const target = folder === null ? null : folder + "/" + nameOf(path);
  if (target) {
    requireCheck(safePath(folder) && fileInfo(target)?.type === info.type);
    requireCheck(target.toLowerCase() !== path.toLowerCase(), "SameFolder");
  }
  await checkFile(path, info.type, "NotWritable");
  const before = target ? { bytes: await readWhole(path) } : await sample(path);
  const bytes = placeholder();
  requireCheck(before.bytes.length > bytes.length, "AlreadyEmpty");
  requireCheck(matchesHeader(info.format, before.bytes), "WrongFormat");
  const destination = target ? await destinationState(target) : null;
  const ticket = Object.freeze({
    path,
    size: target ? before.bytes.length : before.size,
    newSize: bytes.length,
    type: info.type,
    target,
    targetSize: destination?.size ?? null,
    conflict: !!destination && !destination.marker,
    confirmation: needsName(path) || (target && needsName(target)) ? nameOf(path) : "",
  });
  pending.set(ticket, { source: target ? await fingerprint(before.bytes) : before, destination });
  return ticket;
}

async function upload(path, bytes, type, active) {
  requireGM();
  requireCheck(active(), "Inactive");
  requireCheck(fileInfo(path)?.type === type);
  const file = new File([bytes], nameOf(path), { type });
  const result = await foundry.applications.apps.FilePicker.upload("data", parent(path), file, {}, { notify: false });
  requireCheck(result && !result.error && safePath(result.path, true) === path, "UploadError");
}

async function copy(ticket, previous, active) {
  const { path, target, type } = ticket;
  const original = await readWhole(path);
  requireCheck(equal(await fingerprint(original), previous.source), "Changed");
  const current = await destinationState(target);
  const expected = previous.destination;
  requireCheck(
    expected === null
      ? current === null
      : current &&
          current.size === expected.size &&
          current.marker === expected.marker &&
          equal(current.fingerprint, expected.fingerprint),
    "DestinationChanged",
  );

  await upload(target, original, type, active);
  // A changed source, partial copy or unexpected server response must stop
  // the operation before the first write to the source.
  await checkFile(target, type, "CopyError");
  requireCheck(equal(original, await readWhole(target)), "CopyError");
  await checkFile(path, type);
  requireCheck(equal(original, await readWhole(path)), "Changed");
}

/** Consume a reviewed ticket, verify any copy and replace the source with a marker. */
export async function replace(ticket, confirmation = "", { overwrite = false, active = () => true } = {}) {
  requireGM();
  const previous = pending.get(ticket);
  requireCheck(previous);
  pending.delete(ticket);
  const { path, type, target } = ticket;
  requireCheck(!ticket.confirmation || confirmation === ticket.confirmation, "ConfirmName");
  requireCheck(!ticket.conflict || overwrite === true, "ConfirmOverwrite");
  await checkFile(path, type);
  if (target) {
    await copy(ticket, previous, active);
  } else {
    const now = await sample(path);
    requireCheck(now.stamp === previous.source.stamp && equal(now.bytes, previous.source.bytes), "Changed");
  }

  const bytes = placeholder();
  await upload(path, bytes, type, active);
  let saved;
  try {
    saved = await sample(path);
  } catch {
    requireCheck(false, "VerifyError");
  }
  requireCheck(isReplacement(saved, bytes), "VerifyError");
}

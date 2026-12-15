import { MODULE_ID, translationKey } from "./constants.js";
import { fileInfo, matchesHeader, nameOf, needsName, parent, placeholder, ROOTS, safePath } from "./media.js";

function requireCheck(ok, key = "Blocked") {
  if (!ok) throw new Error(game.i18n.localize(translationKey(key)));
}

export function requireGM() {
  requireCheck(game.user?.isGM && game.user.role === CONST.USER_ROLES.GAMEMASTER, "GMOnly");
}

// Use only the core data source. No picker instance, path input, favorites,
// other storage providers or last-browsed directory can change the root.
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
    return [...new Set(paths.filter((path) => path && parent(path) === folder))].sort(
      (a, b) => a.localeCompare(b, game.i18n.lang, { numeric: true })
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
  requireCheck(safePath(path));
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
    cache: "no-store", mode: "same-origin", redirect: "error", headers: { Range: "bytes=0-4095" },
  });
  requireCheck(response.ok && response.body, "ReadError");
  const reader = response.body.getReader();
  const buffer = new Uint8Array(4096);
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
  const headers = response.headers;
  const range = headers.get("content-range");
  const size = response.status === 206
    ? Number(range?.match(/^bytes 0-\d+\/(\d+)$/i)?.[1])
    : length < buffer.length ? length : Number(headers.get("content-length"));
  if (response.status === 206) requireCheck(size >= length && length > 0, "ReadError");
  const stamp = [headers.get("etag"), headers.get("last-modified"), size].join("|");
  return { bytes: buffer.subarray(0, length), size, stamp };
}

// A browser-local hint saves a request for every untouched file. Never use
// stored paths as input, and show a newly uploaded replacement immediately.
const hidden = new Set();
function remember(key, value) {
  if (value) hidden.add(key);
  else hidden.delete(key);
  try {
    if (value) localStorage.setItem(key, "1");
    else localStorage.removeItem(key);
  } catch { /* Session-only fallback when storage is disabled. */ }
}

export async function visibleFiles(files) {
  requireGM();
  const visible = [];
  for (const path of files) {
    const info = fileInfo(path);
    if (!info) continue;
    const key = MODULE_ID + ":" + route(path);
    let known = hidden.has(key);
    try { known ||= localStorage.getItem(key) === "1"; } catch { /* Storage disabled. */ }
    if (known) {
      try {
        if (isReplacement(await sample(path), placeholder(info.format))) continue;
        remember(key, false);
      } catch { /* An unreadable file must not disappear from the list. */ }
    }
    visible.push(path);
  }
  return visible;
}

// A token binds confirmation to one checked path and one observed file.
const pending = new WeakMap();
export async function prepare(path) {
  requireGM();
  const info = fileInfo(path);
  requireCheck(info);
  const listing = await list(parent(path));
  requireCheck(listing.writable && listing.files.includes(path), "NotWritable");
  const before = await sample(path);
  requireCheck(matchesHeader(info.format, before.bytes), "WrongFormat");
  const bytes = placeholder(info.format);
  requireCheck(!isReplacement(before, bytes), "AlreadyEmpty");
  const ticket = Object.freeze({
    path, size: before.size, newSize: bytes.length, type: info.type,
    marker: info.kind === "marker", confirmation: needsName(path) ? nameOf(path) : "",
  });
  pending.set(ticket, before);
  return ticket;
}

export async function replace(ticket, confirmation = "") {
  requireGM();
  const previous = pending.get(ticket);
  requireCheck(previous);
  pending.delete(ticket);
  const { path } = ticket;
  requireCheck(!needsName(path) || confirmation === nameOf(path), "ConfirmName");
  const info = fileInfo(path);
  requireCheck(info && info.type === ticket.type);
  const folder = parent(path);
  const current = await list(folder);
  requireCheck(current.writable && current.files.includes(path), "Changed");
  const now = await sample(path);
  requireCheck(now.stamp === previous.stamp && equal(now.bytes, previous.bytes), "Changed");

  const bytes = placeholder(info.format);
  const file = new File([bytes], nameOf(path), { type: info.type });
  requireGM();
  requireCheck(fileInfo(path)?.type === ticket.type);
  const result = await foundry.applications.apps.FilePicker.upload("data", folder, file, {}, { notify: false });
  requireCheck(result && !result.error && safePath(result.path, true) === path, "UploadError");
  let saved;
  try {
    saved = await sample(path);
  } catch {
    requireCheck(false, "VerifyError");
  }
  requireCheck(isReplacement(saved, bytes), "VerifyError");
  remember(MODULE_ID + ":" + route(path), true);
}

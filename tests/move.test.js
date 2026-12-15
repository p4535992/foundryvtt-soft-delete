import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { prepare, replace } from "../src/scripts/storage.js";

const source = "worlds/demo/chat/Café map.txt";
const destination = "modules/demo/maps";
const target = destination + "/Café map.txt";
const encode = (path) => path.split("/").map(encodeURIComponent).join("/");
const original = Uint8Array.from({ length: 9500 }, (_, i) => i % 251);
const marker = Uint8Array.of(0);
let disk, writes, reads, picker, blocked, dirs;

beforeEach(() => {
  disk = new Map([[source, original.slice()]]);
  reads = [];
  writes = [];
  dirs = [];
  blocked = new Set();
  picker = {
    async browse(provider, folder) {
      assert.equal(provider, "data");
      reads.push(folder);
      return { target: encode(folder), files: [...disk.keys()].map(encode), dirs, canUpload: !blocked.has(folder) };
    },
    async upload(provider, folder, data, body, options) {
      assert.equal(provider, "data");
      assert.deepEqual(body, {});
      assert.equal(options.notify, false);
      assert.equal(data.type, "text/plain");
      const path = folder + "/" + data.name;
      writes.push(path);
      disk.set(path, new Uint8Array(await data.arrayBuffer()));
      return { path: encode(path) };
    },
  };
  Object.assign(globalThis, {
    CONST: {
      USER_ROLES: { GAMEMASTER: 4 },
      UPLOADABLE_FILE_EXTENSIONS: { txt: "text/plain", json: "application/json" },
      MEDIA_MIME_TYPES: ["text/plain", "application/json"],
    },
    game: { user: { isGM: true, role: 4 }, i18n: { lang: "en", localize: (key) => key } },
    window: { location: new URL("https://test.invalid/prefix/game") },
    foundry: { utils: { getRoute: (path) => "/prefix/" + path }, applications: { apps: { FilePicker: picker } } },
    fetch: async (url, opts) => {
      assert.equal(opts.redirect, "error");
      assert.equal(opts.mode, "same-origin");
      assert.equal(opts.cache, "no-store");
      const path = decodeURIComponent(new URL(url).pathname.slice("/prefix/".length));
      reads.push(path);
      const bytes = disk.get(path);
      if (!bytes) return new Response(null, { status: 404 });
      return new Response(bytes, { headers: { "content-length": bytes.length } });
    },
  });
});

test("a move writes and verifies the whole destination before leaving exactly one zero byte", async () => {
  const ticket = await prepare(source, destination);
  assert.equal(ticket.target, target);
  assert.equal(ticket.size, original.length);
  assert.equal(ticket.targetSize, null);
  assert.equal(ticket.conflict, false);
  assert.deepEqual(writes, []);
  const upload = picker.upload;
  picker.upload = async (...args) => {
    if (args[1] !== destination) {
      assert.deepEqual(disk.get(target), original);
      assert.ok(reads.includes(target));
    }
    const result = await upload(...args);
    reads.length = 0;
    return result;
  };
  await replace(ticket);
  assert.deepEqual(writes, [target, source]);
  assert.deepEqual(disk.get(source), marker);
  assert.deepEqual(disk.get(target), original);
  await assert.rejects(replace(ticket), /Blocked/);
});

test("only the exact marker is reusable without explicit permission", async () => {
  for (const data of [new Uint8Array(), Uint8Array.of(1), new Uint8Array(2), new Uint8Array(49), original]) {
    disk.set(target, data);
    const ticket = await prepare(source, destination);
    assert.equal(ticket.targetSize, data.length);
    assert.equal(ticket.conflict, true);
    await assert.rejects(replace(ticket, "", { overwrite: "yes" }), /ConfirmOverwrite/);
    assert.deepEqual(writes, []);
  }
  disk.set(target, marker);
  const ticket = await prepare(source, destination);
  assert.equal(ticket.conflict, false);
  assert.equal(ticket.targetSize, 1);
  await replace(ticket);
  assert.deepEqual(disk.get(target), original);
  assert.deepEqual(disk.get(source), marker);
});

test("a confirmed collision overwrites the exact file and preserves the filename", async () => {
  disk.set(target, Uint8Array.of(7));
  await replace(await prepare(source, destination), "", { overwrite: true });
  assert.deepEqual(writes, [target, source]);
  assert.deepEqual(disk.get(target), original);
  assert.deepEqual(disk.get(source), marker);
});

test("sensitive destinations require the exact name even when the source is ordinary", async () => {
  const path = "worlds/demo/chat/module.json";
  disk.set(path, Uint8Array.of(123, 125));
  const ticket = await prepare(path, "modules/demo");
  assert.equal(ticket.confirmation, "module.json");
  await assert.rejects(replace(ticket, "wrong.json"), /ConfirmName/);
  assert.deepEqual(writes, []);
});

test("reject same folder, unsafe paths and package roots before reading anything", async () => {
  for (const path of [
    "worlds/demo/chat",
    "worlds/DEMO/chat",
    "systems/x",
    "modules",
    "worlds",
    "modules/demo/systems",
    "../worlds",
    "https://test.invalid/modules/demo",
    "modules/%2E%2E/foo",
  ]) {
    await assert.rejects(prepare(source, path));
  }
  assert.deepEqual(reads, []);
  assert.deepEqual(writes, []);
});

test("reject directories and ambiguous file names at the intended destination", async () => {
  dirs = [encode(target)];
  await assert.rejects(prepare(source, destination), /DestinationChanged/);
  dirs = [];
  disk.set(target.replace("map.txt", "MAP.txt"), marker);
  await assert.rejects(prepare(source, destination), /DestinationChanged/);
  assert.deepEqual(writes, []);
});

test("new, removed or changed conflicts after review cannot be silently overwritten", async () => {
  let ticket = await prepare(source, destination);
  disk.set(target, marker);
  await assert.rejects(replace(ticket), /DestinationChanged/);
  ticket = await prepare(source, destination);
  disk.set(target, Uint8Array.of(2));
  await assert.rejects(replace(ticket), /DestinationChanged/);
  disk.set(target, original.slice());
  ticket = await prepare(source, destination);
  disk.get(target)[9000] ^= 1;
  await assert.rejects(replace(ticket, "", { overwrite: true }), /DestinationChanged/);
  ticket = await prepare(source, destination);
  disk.delete(target);
  await assert.rejects(replace(ticket, "", { overwrite: true }), /DestinationChanged/);
  assert.deepEqual(writes, []);
});

test("unlisted files and ambiguous HTTP failures block a new destination", async () => {
  const fetch = globalThis.fetch;
  for (const status of [200, 403, 500]) {
    globalThis.fetch = async (url, opts) =>
      url.endsWith(encode(target)) ? new Response("hidden", { status }) : fetch(url, opts);
    await assert.rejects(prepare(source, destination), /DestinationChanged/);
  }
  assert.deepEqual(writes, []);
});

test("reject partial source downloads, a short body and an edited source after review", async () => {
  const fetch = globalThis.fetch;
  for (const response of [
    new Response(original, { status: 206 }),
    new Response(original, { headers: { "content-range": "bytes 0-9499/9501" } }),
    new Response(original, { headers: { "content-length": "9501" } }),
  ]) {
    globalThis.fetch = async () => response;
    await assert.rejects(prepare(source, destination), /ReadError/);
  }
  globalThis.fetch = fetch;
  const ticket = await prepare(source, destination);
  disk.get(source)[8999] ^= 1;
  await assert.rejects(replace(ticket), /Changed/);
  assert.deepEqual(writes, []);
});

test("permission loss, another picker or read-only destination aborts before copy", async () => {
  const ticket = await prepare(source, destination);
  globalThis.game.user.isGM = false;
  await assert.rejects(replace(ticket), /GMOnly/);
  globalThis.game.user.isGM = true;
  await assert.rejects(replace(ticket, "", { active: () => false }), /Inactive/);
  const next = await prepare(source, destination);
  blocked.add(destination);
  await assert.rejects(replace(next), /NotWritable/);
  await assert.rejects(prepare(source, destination), /NotWritable/);
  assert.deepEqual(writes, []);
});

test("a renamed, rejected or damaged copy never triggers the source upload", async () => {
  const upload = picker.upload;
  for (const mode of ["rename", "error", "rejection", "corrupt", "missing"]) {
    disk.delete(target);
    picker.upload = async (...args) => {
      assert.equal(args[1], destination);
      if (mode === "rename") return { path: target + ".bak" };
      if (mode === "error") return { path: target, error: "Denied" };
      if (mode === "rejection") throw Error("offline");
      if (mode === "missing") return { path: target };
      const result = await upload(...args);
      disk.get(target)[9000] ^= 1;
      return result;
    };
    await assert.rejects(replace(await prepare(source, destination)), /UploadError|offline|CopyError|ReadError/);
    assert.deepEqual(disk.get(source), original);
  }
  assert.ok(!writes.includes(source));
});

test("changes during copy, including loss of access, preserve the current source", async () => {
  const upload = picker.upload;
  for (const mode of ["changed", "role", "closed", "readOnly"]) {
    let active = true;
    blocked.clear();
    globalThis.game.user.isGM = true;
    disk.delete(target);
    disk.set(source, original.slice());
    picker.upload = async (...args) => {
      const result = await upload(...args);
      if (mode === "changed") disk.get(source)[9000] ^= 1;
      if (mode === "role") globalThis.game.user.isGM = false;
      if (mode === "closed") active = false;
      if (mode === "readOnly") blocked.add("worlds/demo/chat");
      return result;
    };
    await assert.rejects(
      replace(await prepare(source, destination), "", { active: () => active }),
      /Changed|GMOnly|Inactive/,
    );
    assert.deepEqual(disk.get(target), original);
    assert.equal(disk.get(source).length, original.length);
  }
  assert.ok(!writes.includes(source));
});

test("a failure writing the source marker leaves the verified destination available", async () => {
  const upload = picker.upload;
  picker.upload = async (...args) => (args[1] === destination ? upload(...args) : { error: "denied" });
  await assert.rejects(replace(await prepare(source, destination)), /UploadError/);
  assert.deepEqual(disk.get(target), original);
  assert.deepEqual(disk.get(source), original);
});

test("do not replace the source when the uploaded copy cannot be listed", async () => {
  const browse = picker.browse;
  picker.browse = async (...args) => {
    const listing = await browse(...args);
    listing.files = listing.files.filter((file) => file !== encode(target));
    return listing;
  };
  await assert.rejects(replace(await prepare(source, destination)), /CopyError/);
  assert.deepEqual(writes, [target]);
  assert.deepEqual(disk.get(source), original);
  assert.deepEqual(disk.get(target), original);
});

test("hosts without Web Crypto still detect byte changes outside the sampled prefix", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  Object.defineProperty(globalThis, "crypto", { value: {}, configurable: true });
  try {
    const ticket = await prepare(source, destination);
    disk.get(source)[9100] ^= 1;
    await assert.rejects(replace(ticket), /Changed/);
    assert.deepEqual(writes, []);
    await replace(await prepare(source, destination));
    assert.deepEqual(disk.get(source), marker);
    assert.equal(disk.get(target)[9100], original[9100] ^ 1);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "crypto", descriptor);
    else delete globalThis.crypto;
  }
});

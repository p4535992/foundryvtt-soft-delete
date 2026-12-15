import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileInfo, safePath, placeholder, matchesHeader } from "../src/scripts/media.js";
import { list, locate, prepare, replace, visibleFiles } from "../src/scripts/storage.js";
import { MODULE_ID, MODULE_VERSION } from "../src/scripts/constants.js";

const types = Object.fromEntries(Object.entries({
  "image/": "apng avif bmp gif jpeg png tiff webp", "audio/": "aac flac ogg opus wav", "video/": "mp4 webm",
}).flatMap(([prefix, formats]) => formats.split(" ").map((f) => [f, prefix + f])));
Object.assign(types, {
  jpg: "image/jpeg", svg: "image/svg+xml", ogv: "video/ogg", m4v: "video/mp4", mid: "audio/midi",
  m4a: "audio/mp4", mp3: "audio/mpeg", json: "application/json", pdf: "application/pdf",
  txt: "text/plain", md: "text/markdown", csv: "text/csv", tsv: "text/tab-separated-values",
  xml: "application/xml", yaml: "application/yaml", yml: "application/yaml", ttf: "font/ttf",
  glb: "model/gltf-binary", gltf: "model/gltf+json", obj: "model/obj", mtl: "model/mtl",
  fbx: "application/octet-stream", woff2: "font/woff2",
});
const gm = { isGM: true, role: 4 };
const root = "modules/demo/storage";
const file = root + "/map 1.webp";
const original = (ext = "webp") => new Uint8Array([...placeholder(ext), 1, 2, 3]);
const encode = (path) => path.replaceAll(" ", "%20");
let disk, writes, reads, picker, storage;

beforeEach(() => {
  disk = new Map([[file, original()]]);
  reads = [];
  writes = [];
  storage = new Map();
  picker = {
    async browse(source, target) {
      assert.equal(source, "data");
      reads.push(target);
      return { target: encode(target), files: [...disk.keys()].map(encode), dirs: [] };
    },
    async upload(source, folder, data) {
      assert.equal(source, "data");
      const path = folder + "/" + data.name;
      assert.ok(disk.has(path));
      writes.push([path, data.type]);
      disk.set(path, new Uint8Array(await data.arrayBuffer()));
      return { path: encode(path) };
    },
  };
  Object.assign(globalThis, {
    CONST: { USER_ROLES: { GAMEMASTER: 4 }, MEDIA_MIME_TYPES: Object.values(types), UPLOADABLE_FILE_EXTENSIONS: types },
    game: { user: gm, i18n: { localize: (k) => k, lang: "en" } },
    foundry: { applications: { apps: { FilePicker: picker } }, utils: { getRoute: (p) => "/table/" + p } },
    window: { location: new URL("https://test.invalid/table/game") },
    localStorage: {
      getItem: (key) => storage.get(key), setItem: (key, v) => storage.set(key, v), removeItem: (key) => storage.delete(key),
    },
    fetch: async (url, opts) => {
      assert.equal(opts.redirect, "error");
      assert.equal(opts.mode, "same-origin");
      const path = decodeURIComponent(new URL(url).pathname.slice("/table/".length));
      reads.push(path);
      assert.ok(disk.has(path));
      return new Response(disk.get(path));
    },
  });
});

test("the manifest and source ship only the English locale", () => {
  const json = (path) => JSON.parse(readFileSync(path, "utf8"));
  const manifest = json("src/module.json");
  assert.equal(manifest.id, MODULE_ID);
  assert.equal(json("package.json").version, MODULE_VERSION);
  assert.equal(manifest.version, MODULE_VERSION);
  assert.deepEqual(manifest.esmodules, ["module.js"]);
  assert.deepEqual(manifest.languages, [{ lang: "en", name: "English", path: "lang/en.json" }]);
  assert.deepEqual(readdirSync("src/lang"), ["en.json"]);
  const strings = json("src/lang/en.json")[MODULE_ID];
  assert.equal(strings.Open, "Browse files");
  assert.ok(Object.values(strings).every((value) => typeof value === "string" && value.trim()));
});

test("registers exactly one restricted settings menu at init", async () => {
  const menus = [];
  globalThis.Hooks = { once(name, fn) { assert.equal(name, "init"); fn(); } };
  foundry.applications.api = { ApplicationV2: class {}, HandlebarsApplicationMixin: (base) => base };
  game.settings = { registerMenu: (...args) => menus.push(args) };
  await import("../src/module.js");
  assert.equal(menus.length, 1);
  assert.equal(menus[0][0], MODULE_ID);
  assert.equal(menus[0][2].restricted, true);
  assert.equal(menus[0][2].type.DEFAULT_OPTIONS.id, MODULE_ID + "-settings");
});

test("reject unsafe paths before any browser, upload or request", async () => {
  for (const dir of ["", "/", null, "data", "assets", "systems", "systems/dnd5e", "/modules/demo", "modules/",
    "worlds//a", "Modules/demo", "modules/a/../../systems", "modules/..", "modules/demo/Systems",
    "modules/demo\\..\\systems", "modules/%2E%2e", "modules/a%2Fetc", "modules/a%252Fetc", "modules/demo.",
    "modules/hidden?name=1", "modules/demo#x", "modules/.hidden", "worlds/data:uri", "https://example.invalid",
    "modules/a\u0000", "modules/a\u202e", "modules/*", "modules/.. /foo", "worlds/%", "modules/．．"]) {
    assert.equal(safePath(dir, true), null, dir);
    await assert.rejects(list(dir));
    await assert.rejects(prepare(dir + "/file.png"));
  }
  assert.deepEqual(reads, []);
  assert.deepEqual(writes, []);
});

test("a server listing must belong to this exact folder and contain direct children", async () => {
  picker.browse = async () => ({
    target: root, dirs: [root + "/maps", root + "/../test", "systems/dnd5e", root + "/a/b"],
    files: [encode(file), file, root + "/a/file.ogg", root + "/data.json", root + "/unknown.xyz", "systems/dnd5e/test.webp",
      "worlds/other/image.png", root + "/%2E%2E/secret.jpg", root + "/..%2fother.png", root + "/a%255Cb.jpg"],
  });
  assert.deepEqual(await list(root), { folders: [root + "/maps"], files: [root + "/data.json", file], unsupported: [root + "/unknown.xyz"], writable: true });
  picker.browse = async () => ({ target: "systems/dnd5e", files: [file], dirs: [] });
  await assert.rejects(list(root));
  picker.browse = async () => ({ source: "s3", target: root, files: [file], dirs: [] });
  await assert.rejects(prepare(file));
  assert.deepEqual(reads, []);
  assert.deepEqual(writes, []);
});

test("requires a package directory, a supported extension and media header where applicable", async () => {
  for (const path of ["worlds/file.png", "modules/file.webm", "modules/demo/storage", root + "/fake.png.js",
    root + "/not-listed.dat", root + "/audio.mp3.exe", root + "/a.json.bak", root + "/x.constructor", root + "/a.zip"]) {
    assert.equal(fileInfo(path), null);
    await assert.rejects(prepare(path));
  }
  assert.deepEqual(reads, []);
  disk.set(file, new TextEncoder().encode('{"fake":true}'));
  await assert.rejects(prepare(file), /WrongFormat/);
  CONST.MEDIA_MIME_TYPES = ["audio/ogg"];
  await assert.rejects(prepare(file), /Blocked/);
  assert.deepEqual(writes, []);
});

test("restrict to GM at browse, confirmation and upload time", async () => {
  const ticket = await prepare(file);
  const prior = reads.length;
  for (const user of [{ isGM: false, role: 1 }, { isGM: true, role: 3 }, null]) {
    game.user = user;
    await assert.rejects(list(root), /GMOnly/);
    await assert.rejects(prepare(file), /GMOnly/);
    await assert.rejects(replace(ticket), /GMOnly/);
  }
  assert.equal(reads.length, prior);
  assert.deepEqual(writes, []);
});

test("requires a current selection and permissions, rejects a changed file", async () => {
  await assert.rejects(replace({ path: file }));
  await assert.rejects(prepare(root + "/not-listed.webp"));
  const ticket = await prepare(file);
  assert.deepEqual(writes, []);
  disk.get(file)[0] = 0;
  await assert.rejects(replace(ticket), /Changed/);
  picker.browse = async () => ({ target: root, dirs: [], files: [file], canUpload: false });
  await assert.rejects(prepare(file), /NotWritable/);
  assert.deepEqual(writes, []);
});

test("supports both roots, accented names, exact MIME types and tiny replacements", async () => {
  for (const [ext, type] of Object.entries(types).filter(([, type]) => /^(audio|video|image)\//.test(type))) {
    const path = "worlds/one/Café maps/Media." + ext;
    const { format } = fileInfo(path);
    disk.set(path, original(format));
    assert.ok(matchesHeader(format, placeholder(format)), format);
    const ticket = await prepare(path);
    assert.ok(ticket.newSize < 4096);
    await replace(ticket);
    assert.deepEqual(writes.at(-1), [path, type]);
    assert.deepEqual(disk.get(path), placeholder(format));
    await assert.rejects(replace(ticket));
  }
  await replace(await prepare(file));
  assert.deepEqual(writes.at(-1), [file, "image/webp"]);
  assert.deepEqual(await visibleFiles([file]), []);
  await assert.rejects(prepare(file), /AlreadyEmpty/);
  disk.set(file, original());
  assert.deepEqual(await visibleFiles([file]), [file]);
});

test("overwrite in place and hide only the verified entry in this picker", async () => {
  const path = "worlds/demo/uploads/map.webp";
  disk.set(path, new Uint8Array([...placeholder("webp"), ...new Uint8Array(1024)]));
  const paths = [...disk.keys()];
  const other = disk.get(file).slice();
  const ticket = await prepare(path);
  assert.equal(writes.length, 0);
  await replace(ticket);
  assert.deepEqual(writes, [[path, "image/webp"]]);
  assert.deepEqual([...disk.keys()], paths);
  assert.deepEqual(disk.get(file), other);
  assert.equal(disk.get(path).length, 34);
  assert.deepEqual((await list("worlds/demo/uploads")).files, [path]);
  assert.deepEqual(await visibleFiles(paths), [file]);
});

test("never report success for a renamed or ignored upload or server error", async () => {
  picker.upload = async () => ({ path: root + "/map 1 (1).webp" });
  await assert.rejects(replace(await prepare(file)), /UploadError/);
  picker.upload = async () => ({ path: file });
  await assert.rejects(replace(await prepare(file)), /VerifyError/);
  picker.upload = async () => ({ path: file, error: "Permission denied" });
  await assert.rejects(replace(await prepare(file)), /UploadError/);
  assert.deepEqual(await visibleFiles([file]), [file]);
  assert.equal(storage.size, 0);
});

test("handle a server that returns partial content, with an explicit size", async () => {
  const bytes = original();
  globalThis.fetch = async () => new Response(bytes, { status: 206, headers: {
    "content-range": "bytes 0-" + (bytes.length - 1) + "/2255784",
  } });
  assert.equal((await prepare(file)).size, 2255784);
});

test("refuse a stale selection if the server drops its file", async () => {
  const ticket = await prepare(file);
  disk.clear();
  await assert.rejects(replace(ticket), /Changed/);
  assert.deepEqual(writes, []);
});

test("no upload if the current user loses GM privileges during confirmation", async () => {
  const ticket = await prepare(file);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (...args) => {
    const response = await originalFetch(...args);
    game.user = { isGM: false, role: 1 };
    return response;
  };
  await assert.rejects(replace(ticket), /GMOnly/);
  assert.deepEqual(writes, []);
});

test("reject off-site routes without fetching media", async () => {
  foundry.utils.getRoute = (p) => "https://outside.invalid/" + p;
  await assert.rejects(prepare(file), /Blocked/);
  assert.deepEqual(reads, [root]);
  assert.deepEqual(writes, []);
});

test("two simultaneous confirmations cannot upload twice", async () => {
  const ticket = await prepare(file);
  const results = await Promise.allSettled([replace(ticket), replace(ticket)]);
  assert.deepEqual(results.map((result) => result.status), ["fulfilled", "rejected"]);
  assert.deepEqual(writes, [[file, "image/webp"]]);
});

test("reject a rewritten URL aimed at a system, even when it contains an allowed suffix", async () => {
  foundry.utils.getRoute = (p) => "/systems/test/" + p;
  await assert.rejects(prepare(file), /Blocked/);
  assert.deepEqual(reads, [root]);
  assert.deepEqual(writes, []);
});

test("every supported non-media extension uses the exact server MIME and reversible visibility state", async () => {
  for (const [ext, type] of Object.entries(types).filter(([, type]) => !/^(audio|video|image)\//.test(type))) {
    const path = "modules/demo/storage/Uploads/Test." + ext.toUpperCase();
    const bytes = new TextEncoder().encode("a previously existing file");
    disk.set(path, bytes);
    const ticket = await prepare(path);
    assert.equal(ticket.type, type);
    assert.ok(ticket.newSize > 0 && ticket.newSize <= 4096);
    await replace(ticket);
    assert.deepEqual(writes.at(-1), [path, type]);
    assert.deepEqual(disk.get(path), placeholder(fileInfo(path).format));
    assert.deepEqual(await visibleFiles([path]), []);
    disk.set(path, bytes);
    assert.deepEqual(await visibleFiles([path]), [path]);
  }
});

test("data, PDF and 3D replacements have the expected structure", () => {
  const decode = (format) => new TextDecoder().decode(placeholder(format));
  assert.deepEqual(JSON.parse(decode("json")), {});
  assert.equal(decode("xml").trim(), "<empty/>");
  const pdf = decode("pdf");
  assert.ok(pdf.startsWith("%PDF-1.4"));
  assert.equal(pdf.indexOf("xref"), Number(pdf.match(/startxref\n(\d+)/)[1]));
  const glb = placeholder("glb");
  assert.equal(new DataView(glb.buffer).getUint32(8, true), glb.length);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(glb.slice(20))), JSON.parse(decode("gltf")));
});

test("a future uploadable extension is eligible only when Foundry also allows overwrites", async () => {
  const path = "worlds/test/custom.new-format";
  CONST.UPLOADABLE_FILE_EXTENSIONS = { ...types, "new-format": "application/x-test" };
  disk.set(path, new Uint8Array([5, 6, 7]));
  assert.equal(fileInfo(path), null);
  assert.deepEqual((await list("worlds/test")).unsupported, [path]);
  await assert.rejects(prepare(path), /Blocked/);
  CONST.MEDIA_MIME_TYPES.push("application/x-test");
  const ticket = await prepare(path);
  assert.equal(ticket.marker, true);
  await replace(ticket);
  assert.deepEqual(writes, [[path, "application/x-test"]]);
  assert.deepEqual(disk.get(path), Uint8Array.of(0));
});

test("package manifests, packs and world data require exact additional confirmation", async () => {
  for (const path of ["modules/demo/module.json", "worlds/demo/world.json", "modules/demo/packs/test.json",
    "worlds/demo/data/notes.txt"]) {
    disk.set(path, new TextEncoder().encode('{"id":"demo"}'));
    const ticket = await prepare(path);
    assert.equal(ticket.confirmation, path.split("/").at(-1));
    const previous = writes.length;
    await assert.rejects(replace(ticket), /ConfirmName/);
    await assert.rejects(replace(await prepare(path), "other.json"), /ConfirmName/);
    assert.equal(writes.length, previous);
    await replace(await prepare(path), ticket.confirmation);
    assert.equal(writes.length, previous + 1);
  }
  assert.equal((await prepare(file)).confirmation, "");
});

test("recheck MIME permissions between review and overwrite", async () => {
  const ticket = await prepare(file);
  CONST.UPLOADABLE_FILE_EXTENSIONS = { ...types, webp: "text/plain" };
  await assert.rejects(replace(ticket), /Blocked/);
  assert.deepEqual(writes, []);
});

test("locate a copied chat link or a relative file path without reading or uploading its contents", async () => {
  const path = "worlds/test/chat-media/Daily note.pdf";
  disk.set(path, new Uint8Array([1]));
  for (const input of [path, "/table/" + encode(path), "https://test.invalid/table/" + encode(path) + "?v=1#page=2"]) {
    const { folder, match } = await locate(input);
    assert.equal(folder, "worlds/test/chat-media");
    assert.equal(match, path);
  }
  assert.equal((await locate(encode(file))).match, file);
  assert.deepEqual(reads, ["worlds/test/chat-media", "worlds/test/chat-media", "worlds/test/chat-media", root]);
  assert.deepEqual(writes, []);
  await assert.rejects(locate("worlds/test/chat-media/missing.pdf"), /NotFound/);
});

test("locate a listed folder, reject pasted links outside existing scope before browsing", async () => {
  picker.browse = async (_, target) => {
    reads.push(target);
    return { target, files: [], dirs: ["worlds/demo/uploads"] };
  };
  assert.deepEqual(await locate("worlds/demo/uploads/"), { folder: "worlds/demo/uploads" });
  assert.deepEqual(await locate("modules/"), { folder: "modules" });
  for (const raw of ["systems/demo/file.pdf", "assets/chat/file.txt", "data:application/pdf;base64,abc",
    "https://outside.invalid/table/" + file, "//outside.invalid/" + file, "https://test.invalid.evil/table/" + file,
    "https://test.invalid/table/systems/demo/test.pdf", "https://test.invalid/table/worlds/test/../../systems/x.json",
    "worlds/test/%2E%2E/systems/file.json", "modules/demo/%252E%252E/file.pdf",
    "modules/demo%2fsystems/file.xml", "worlds/demo/%5C..%5Csystems/test.xml", "worlds//test.pdf"]) {
    await assert.rejects(locate(raw), /InvalidLink/);
  }
  assert.deepEqual(reads, ["worlds/demo"]);
  assert.deepEqual(writes, []);
});

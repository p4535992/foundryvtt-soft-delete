import test, { afterEach, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerNativePicker } from "../src/scripts/applications/native-picker.js";
import { fileSize, measureFiles } from "../src/scripts/storage.js";
import { MODULE_ID } from "../src/scripts/constants.js";

const english = JSON.parse(readFileSync("src/lang/en.json", "utf8"))[MODULE_ID];
const folder = "worlds/test/uploads";
const file = folder + "/notes 1.txt";
const encoded = (path) => path.replaceAll(" ", "%20");
const tick = () => new Promise((resolve) => setImmediate(resolve));
let hooks, setting, enabled, app, viewport, files, writes, reads, errors, dialogs, nextAnswer;

class Row {
  constructor(path) {
    this.dataset = { path: encoded(path) };
    this.classes = new Set();
    this.classList = {
      add: (key) => this.classes.add(key),
      remove: (...keys) => keys.forEach((key) => this.classes.delete(key)),
      toggle: (key, flag) => flag ? this.classes.add(key) : this.classes.delete(key),
    };
    this.buttons = [];
    this.ownerDocument = {
      createElement: (tag) => {
        assert.equal(tag, "button");
        const button = {
          setAttribute(key, value) { this[key] = value; },
          addEventListener(type, cb) { this[type] = cb; },
          remove: () => { this.buttons = this.buttons.filter((value) => value !== button); },
        };
        return button;
      },
    };
  }
  closest() { return this; }
  matches() { return this.directory ?? false; }
  append(button) { this.buttons.push(button); }
  get hidden() { return this.classes.has("soft-delete-hidden"); }
  async trash() {
    const button = this.buttons[0];
    assert.equal(button.type, "button");
    let prevented = false;
    let stopped = false;
    await button.click({ preventDefault() { prevented = true; }, stopPropagation() { stopped = true; } });
    assert.ok(prevented && stopped);
  }
}

function render(context = {}) {
  app.results = { target: app.target, files: [...files.keys()].map(encoded) };
  return hooks.renderFilePicker(app, viewport, context);
}

beforeEach(() => {
  files = new Map([[file, new Uint8Array(80)]]);
  reads = [];
  writes = [];
  errors = [];
  dialogs = [];
  nextAnswer = "cancel";
  enabled = true;
  app = { activeSource: "data", target: folder, canUpload: true };
  viewport = { rows: [new Row(file)], querySelectorAll() { return this.rows; } };
  hooks = {};
  Object.assign(globalThis, {
    Hooks: { on(key, cb) { hooks[key] = cb; } },
    game: {
      user: { isGM: true, role: 4 },
      i18n: { lang: "en", localize: (key) => english[key.split(".").at(-1)] },
      settings: {
        register(id, key, option) { assert.equal(id, MODULE_ID); assert.equal(key, "hideSmall"); setting = option; },
        get: () => enabled,
      },
    },
    CONST: {
      USER_ROLES: { GAMEMASTER: 4 },
      UPLOADABLE_FILE_EXTENSIONS: { txt: "text/plain", json: "application/json" },
      MEDIA_MIME_TYPES: ["text/plain", "application/json"],
    },
    ui: { notifications: { info() {}, error: (msg) => errors.push(msg) } },
    window: { location: new URL("https://test.invalid/prefix/game") },
    foundry: {
      utils: { getRoute: (path) => "/prefix/" + path },
      applications: {
        api: { DialogV2: { wait: async (config) => {
          dialogs.push(config);
          assert.equal(config.buttons[0].action, "cancel");
          assert.equal(config.buttons[0].default, true);
          assert.equal(config.modal, true);
          if (typeof nextAnswer === "function") return nextAnswer();
          if (!nextAnswer || nextAnswer === "cancel") return nextAnswer;
          const elements = { confirmFile: { value: nextAnswer } };
          return config.buttons[1].callback({}, { form: { elements } });
        } } },
        apps: { FilePicker: {
          async browse(source, target) {
            assert.equal(source, "data");
            return { target, files: [...files.keys()].map(encoded), dirs: [] };
          },
          async upload(source, target, data) {
            assert.equal(source, "data");
            const path = target + "/" + data.name;
            const bytes = new Uint8Array(await data.arrayBuffer());
            files.set(path, bytes);
            writes.push([path, bytes]);
            return { path: encoded(path) };
          },
        } },
      },
    },
    fetch: async (url, opts) => {
      assert.equal(opts.redirect, "error");
      assert.equal(opts.mode, "same-origin");
      const path = decodeURIComponent(new URL(url).pathname.slice("/prefix/".length));
      reads.push(path);
      const bytes = files.get(path);
      if (!bytes) return new Response(null, { status: 404 });
      return new Response(opts.method === "HEAD" ? null : bytes, { headers: { "content-length": bytes.length } });
    },
  });
  registerNativePicker();
});
afterEach(() => hooks.closeFilePicker(app));

test("native picker hides 0–49 bytes, including ordinary small files, and never writes on render", async () => {
  const sizes = [0, 1, 2, 49, 50, 51, 4096];
  files = new Map(sizes.map((n) => [folder + "/file-" + n + ".txt", new Uint8Array(n)]));
  viewport.rows = [...files.keys()].map((path) => new Row(path));
  await render();
  assert.deepEqual(viewport.rows.map((r) => r.hidden), sizes.map((n) => n < 50));
  assert.deepEqual(writes, []);
  enabled = false;
  setting.onChange();
  assert.ok(viewport.rows.every((r) => !r.hidden && r.buttons.length === 1));
  enabled = true;
  setting.onChange();
  await tick();
  assert.deepEqual(viewport.rows.map((r) => r.hidden), sizes.map((n) => n < 50));
});

test("cancel, close and confirmation are separate; deletion preserves the path and re-upload brings it back", async () => {
  const row = viewport.rows[0];
  const upload = foundry.applications.apps.FilePicker.upload;
  await render();
  await render();
  assert.equal(row.buttons.length, 1);
  assert.ok(row.buttons[0]["aria-label"].includes("notes 1.txt"));
  await row.trash();
  nextAnswer = null;
  await row.trash();
  assert.deepEqual(writes, []);
  assert.equal(row.hidden, false);
  assert.ok(dialogs[0].content.includes(file));
  assert.match(dialogs[0].content, /80 B → 1 B/);
  nextAnswer = "confirm";
  await Promise.all([row.trash(), row.trash()]);
  assert.deepEqual(writes, [[file, Uint8Array.of(0)]]);
  assert.ok(row.hidden);
  assert.equal(foundry.applications.apps.FilePicker.upload, upload);
  assert.deepEqual(app.results.files, [encoded(file)]);
  await upload("data", folder, new File([new Uint8Array(50)], "notes 1.txt", { type: "text/plain" }));
  await render();
  assert.equal(files.size, 1);
  assert.equal(row.hidden, false);
  assert.equal(row.buttons.length, 1);
  assert.equal(row.buttons[0].disabled, false);
  assert.deepEqual(errors, []);
});

test("a real re-upload below the threshold is still hidden without being altered", async () => {
  await render();
  nextAnswer = "confirm";
  await viewport.rows[0].trash();
  const replacement = new Uint8Array(49).fill(13);
  files.set(file, replacement);
  await render();
  assert.ok(viewport.rows[0].hidden);
  assert.deepEqual(files.get(file), replacement);
  assert.equal(writes.length, 1);
});

test("GM check, read-only context and type restrictions also apply to native buttons", async () => {
  game.user = { isGM: false, role: 1 };
  files.set(file, new Uint8Array(32));
  await render();
  assert.ok(viewport.rows[0].hidden);
  assert.equal(viewport.rows[0].buttons.length, 0);
  game.user = { isGM: true, role: 4 };
  await render({ canUpload: false });
  assert.equal(viewport.rows[0].buttons.length, 0);
  const unsupported = folder + "/manual.unknown";
  files.set(unsupported, new Uint8Array(88));
  viewport.rows = [new Row(unsupported)];
  await render();
  assert.equal(viewport.rows[0].buttons.length, 0);
  assert.deepEqual(writes, []);
});

test("ignore folder pickers, directories, other sources, system paths and entries outside the current folder", async () => {
  await render({ isFolderPicker: true });
  for (const activeSource of ["s3", "public"]) {
    app.activeSource = activeSource;
    await render();
  }
  app.activeSource = "data";
  for (const target of ["systems/demo", "modules", "worlds", "assets", "modules/demo/../systems"]) {
    app.target = target;
    await render();
  }
  app.target = folder;
  viewport.rows = ["systems/demo/a.txt", "modules/other/note.txt", folder + "/../test.txt", folder + "/ghost.txt"].map((p) => new Row(p));
  viewport.rows.push(Object.assign(new Row(file), { directory: true }));
  await render();
  assert.deepEqual(reads, []);
  assert.ok(viewport.rows.every((r) => r.buttons.length === 0 && !r.hidden));
});

test("native confirmation protects package manifests", async () => {
  const path = "modules/demo/module.json";
  files = new Map([[path, new Uint8Array(90)]]);
  app.target = "modules/demo";
  viewport.rows = [new Row(path)];
  await render();
  nextAnswer = "wrong";
  await viewport.rows[0].trash();
  assert.ok(dialogs[0].content.includes('name="confirmFile"'));
  assert.equal(writes.length, 0);
  assert.deepEqual(errors, [english.ConfirmName]);
  nextAnswer = "module.json";
  await viewport.rows[0].trash();
  assert.deepEqual(writes, [[path, Uint8Array.of(0)]]);
});

test("closing the picker during the prompt cancels the write", async () => {
  await render();
  nextAnswer = () => { hooks.closeFilePicker(app); return { confirmed: true, name: "" }; };
  await viewport.rows[0].trash();
  assert.equal(writes.length, 0);
  assert.equal(viewport.rows[0].buttons.length, 0);
});

test("failed verification does not hide a file", async () => {
  foundry.applications.apps.FilePicker.upload = async () => ({ path: file });
  await render();
  nextAnswer = "confirm";
  await viewport.rows[0].trash();
  assert.equal(viewport.rows[0].hidden, false);
  assert.deepEqual(errors, [english.VerifyError]);
});

test("a delayed size result cannot hide a new directory's rows", async () => {
  let release;
  let signal;
  globalThis.fetch = (_, opts) => {
    signal = opts.signal;
    return new Promise((resolve) => { release = resolve; });
  };
  const measuring = render();
  app.target = "systems/demo";
  await render();
  assert.equal(signal.aborted, true);
  release(new Response(null, { headers: { "content-length": "1" } }));
  await measuring;
  assert.equal(viewport.rows[0].hidden, false);
  assert.equal(viewport.rows[0].buttons.length, 0);
});

test("use a bounded Range fallback and keep uncertain sizes visible", async () => {
  globalThis.fetch = async (_, options) => {
    if (options.method === "HEAD") return new Response(null, { status: 405 });
    assert.equal(options.headers.Range, "bytes=0-49");
    return new Response(new Uint8Array(50), { status: 206, headers: { "content-range": "bytes 0-49/120" } });
  };
  assert.equal(await fileSize(file), 120);
  globalThis.fetch = async (_, opts) => new Response(opts.method === "HEAD" ? null : new Uint8Array(30));
  assert.equal(await fileSize(file), 30);
  globalThis.fetch = async () => new Response(null, { status: 403 });
  assert.equal(await fileSize(file), null);
  globalThis.fetch = async () => { throw Error("offline"); };
  await render();
  assert.equal(viewport.rows[0].hidden, false);
});

test("large lists never start more than four simultaneous probes per scan", async () => {
  let count = 0, peak = 0, done = 0;
  globalThis.fetch = async () => {
    peak = Math.max(peak, ++count);
    await tick();
    count--;
    return new Response(null, { headers: { "content-length": "50" } });
  };
  await measureFiles(Array.from({ length: 60 }, () => ({ path: file })), new AbortController().signal, () => done++);
  assert.equal(peak, 4);
  assert.equal(done, 60);
});

test("the normal upload handler is unchanged and a verified overwrite updates every open view", async () => {
  const otherApp = { ...app };
  const duplicate = new Row(file);
  const originalUpload = foundry.applications.apps.FilePicker.upload;
  await render();
  await hooks.renderFilePicker(otherApp, { querySelectorAll: () => [duplicate] }, { files: [{ path: encoded(file) }] });
  try {
    assert.equal(duplicate.hidden, false);
    nextAnswer = "confirm";
    await viewport.rows[0].trash();
    assert.equal(duplicate.hidden, true);
    assert.equal(foundry.applications.apps.FilePicker.upload, originalUpload);
    assert.deepEqual(writes, [[file, Uint8Array.of(0)]]);
  } finally {
    hooks.closeFilePicker(otherApp);
  }
});

test("disabling the size filter keeps the one-byte entry in the standard picker", async () => {
  enabled = false;
  await render();
  nextAnswer = "confirm";
  await viewport.rows[0].trash();
  assert.equal(viewport.rows[0].hidden, false);
  assert.equal(viewport.rows[0].buttons[0].disabled, true);
  assert.deepEqual(files.get(file), Uint8Array.of(0));
});

test("abort a pending confirmation if the source, upload permission or target changes", async () => {
  await render();
  nextAnswer = () => { app.canUpload = false; return { confirmed: true, name: "" }; };
  await viewport.rows[0].trash();
  assert.equal(writes.length, 0);
  app.canUpload = true;
  nextAnswer = () => { app.target = "systems/demo"; return { confirmed: true, name: "" }; };
  await viewport.rows[0].trash();
  assert.equal(writes.length, 0);
});

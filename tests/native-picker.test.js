import test, { afterEach, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { translations } from "./translations.js";
import { registerNativePicker } from "../src/scripts/applications/native-picker.js";
import { fileSize, measureFiles } from "../src/scripts/storage.js";
import { MODULE_ID } from "../src/scripts/constants.js";

const english = translations[MODULE_ID];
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
      toggle: (key, flag) => (flag ? this.classes.add(key) : this.classes.delete(key)),
    };
    this.buttons = [];
    this.ownerDocument = {
      createElement: (tag) => {
        assert.ok(["button", "input", "div", "output"].includes(tag));
        const button = {
          children: [],
          append(...nodes) {
            this.children.push(...nodes);
          },
          setAttribute(key, value) {
            this[key] = value;
          },
          addEventListener(type, cb) {
            this[type] = cb;
          },
          remove: () => {
            this.buttons = this.buttons.filter((value) => value !== button);
          },
        };
        return button;
      },
    };
  }
  closest() {
    return this;
  }
  matches() {
    return this.directory ?? false;
  }
  append(button, box) {
    this.buttons.push(button);
    this.box = box;
  }
  before(bar) {
    this.bar = bar;
  }
  select() {
    assert.equal(this.box.type, "checkbox");
    assert.ok(!this.box.disabled);
    this.box.checked = true;
    this.box.onchange({ stopPropagation() {} });
  }
  get hidden() {
    return this.classes.has("soft-delete-hidden");
  }
  async trash() {
    const button = this.buttons[0];
    assert.equal(button.type, "button");
    let prevented = false;
    let stopped = false;
    await button.click({
      preventDefault() {
        prevented = true;
      },
      stopPropagation() {
        stopped = true;
      },
    });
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
  viewport = {
    rows: [new Row(file)],
    querySelectorAll() {
      return this.rows;
    },
  };
  hooks = {};
  Object.assign(globalThis, {
    Hooks: {
      on(key, cb) {
        hooks[key] = cb;
      },
    },
    game: {
      user: { isGM: true, role: 4 },
      i18n: { lang: "en", localize: (key) => english[key.split(".").at(-1)] },
      settings: {
        register(id, key, option) {
          assert.equal(id, MODULE_ID);
          assert.equal(key, "hideSmall");
          setting = option;
        },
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
        api: {
          DialogV2: {
            wait: async (config) => {
              dialogs.push(config);
              assert.equal(config.buttons[0].action, "cancel");
              assert.equal(config.buttons[0].default, true);
              assert.equal(config.modal, true);
              if (typeof nextAnswer === "function") return nextAnswer(config);
              if (!nextAnswer || nextAnswer === "cancel") return nextAnswer;
              const elements = { confirmFile: { value: nextAnswer } };
              return config.buttons[1].callback({}, { form: { elements } });
            },
          },
        },
        apps: {
          FilePicker: {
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
          },
        },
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
  assert.deepEqual(
    viewport.rows.map((r) => r.hidden),
    sizes.map((n) => n < 50),
  );
  assert.deepEqual(writes, []);
  enabled = false;
  setting.onChange();
  assert.ok(viewport.rows.every((r) => !r.hidden && r.buttons.length === 1));
  enabled = true;
  setting.onChange();
  await tick();
  assert.deepEqual(
    viewport.rows.map((r) => r.hidden),
    sizes.map((n) => n < 50),
  );
});

test("cancel, close and confirmation are separate; deletion preserves the path and re-upload brings it back", async () => {
  const row = viewport.rows[0];
  const upload = globalThis.foundry.applications.apps.FilePicker.upload;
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
  assert.equal(globalThis.foundry.applications.apps.FilePicker.upload, upload);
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
  globalThis.game.user = { isGM: false, role: 1 };
  files.set(file, new Uint8Array(32));
  await render();
  assert.ok(viewport.rows[0].hidden);
  assert.equal(viewport.rows[0].buttons.length, 0);
  globalThis.game.user = { isGM: true, role: 4 };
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
  viewport.rows = ["systems/demo/a.txt", "modules/other/note.txt", folder + "/../test.txt", folder + "/ghost.txt"].map(
    (p) => new Row(p),
  );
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
  nextAnswer = () => {
    hooks.closeFilePicker(app);
    return { confirmed: true, name: "" };
  };
  await viewport.rows[0].trash();
  assert.equal(writes.length, 0);
  assert.equal(viewport.rows[0].buttons.length, 0);
});

test("failed verification does not hide a file", async () => {
  globalThis.foundry.applications.apps.FilePicker.upload = async () => ({ path: file });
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
    return new Promise((resolve) => {
      release = resolve;
    });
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
  globalThis.fetch = async () => {
    throw Error("offline");
  };
  await render();
  assert.equal(viewport.rows[0].hidden, false);
});

test("large lists never start more than four simultaneous probes per scan", async () => {
  let count = 0,
    peak = 0,
    done = 0;
  globalThis.fetch = async () => {
    peak = Math.max(peak, ++count);
    await tick();
    count--;
    return new Response(null, { headers: { "content-length": "50" } });
  };
  await measureFiles(
    Array.from({ length: 60 }, () => ({ path: file })),
    new AbortController().signal,
    () => done++,
  );
  assert.equal(peak, 4);
  assert.equal(done, 60);
});

test("the normal upload handler is unchanged and a verified overwrite updates every open view", async () => {
  const otherApp = { ...app };
  const duplicate = new Row(file);
  const originalUpload = globalThis.foundry.applications.apps.FilePicker.upload;
  await render();
  await hooks.renderFilePicker(otherApp, { querySelectorAll: () => [duplicate] }, { files: [{ path: encoded(file) }] });
  try {
    assert.equal(duplicate.hidden, false);
    nextAnswer = "confirm";
    await viewport.rows[0].trash();
    assert.equal(duplicate.hidden, true);
    assert.equal(globalThis.foundry.applications.apps.FilePicker.upload, originalUpload);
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
  nextAnswer = () => {
    app.canUpload = false;
    return { confirmed: true, name: "" };
  };
  await viewport.rows[0].trash();
  assert.equal(writes.length, 0);
  app.canUpload = true;
  nextAnswer = () => {
    app.target = "systems/demo";
    return { confirmed: true, name: "" };
  };
  await viewport.rows[0].trash();
  assert.equal(writes.length, 0);
});

function chooseBatch() {
  const other = folder + "/second.txt";
  files.set(other, new Uint8Array(65).fill(19));
  viewport.rows.push(new Row(other));
  return other;
}

function selectAll() {
  const [remove, move] = viewport.rows[0].bar.children;
  assert.ok(remove.disabled && move.disabled);
  for (const row of viewport.rows) row.select();
  assert.ok(!remove.disabled && !move.disabled);
  return { remove, move };
}

function openParent(config) {
  const open = config.buttons.find((button) => button.action === "open");
  if (!open) return null;
  const choose = config.buttons.find((button) => button.action === "choose");
  if (choose) return choose.callback();
  assert.match(config.content, /<option value="0">worlds\/test\//);
  return open.callback({}, { form: { elements: { folder: { selectedIndex: 0 } } } });
}

test("a single confirmation covers the selected files and cancellation preserves the selection", async () => {
  const other = chooseBatch();
  await render();
  const { remove } = selectAll();
  assert.equal(remove.textContent, "Delete selected (2)");
  await remove.onclick();
  assert.equal(dialogs.length, 1);
  assert.ok(dialogs[0].content.includes(file) && dialogs[0].content.includes(other));
  assert.deepEqual(writes, []);
  assert.ok(!remove.disabled);
  nextAnswer = "confirm";
  await remove.onclick();
  assert.equal(dialogs.length, 2);
  assert.deepEqual(writes, [
    [file, Uint8Array.of(0)],
    [other, Uint8Array.of(0)],
  ]);
  assert.ok(viewport.rows.every((row) => row.hidden && row.box.disabled && !row.box.checked));
  assert.ok(remove.disabled);
});

test("cancel the folder chooser or final move review without writing either path", async () => {
  await render();
  const { move } = selectAll();
  await move.onclick();
  assert.equal(dialogs.length, 1);
  assert.deepEqual(writes, []);
  nextAnswer = openParent;
  await move.onclick();
  assert.equal(dialogs.length, 4);
  assert.ok(dialogs.at(-1).content.includes(english.Create));
  assert.deepEqual(writes, []);
  assert.deepEqual(errors, []);
});

test("move selection reuses a hidden marker but requires consent for the real destination", async () => {
  const other = chooseBatch();
  const a = "worlds/test/notes 1.txt";
  const b = "worlds/test/second.txt";
  const savedA = files.get(file);
  const savedB = files.get(other);
  files.set(a, Uint8Array.of(0));
  files.set(b, Uint8Array.of(9));
  await render();
  const { move } = selectAll();
  const otherApp = { ...app, target: "worlds/test" };
  const existing = new Row(a);
  await hooks.renderFilePicker(otherApp, { querySelectorAll: () => [existing] });
  try {
    assert.ok(existing.hidden);
    let approve = false;
    nextAnswer = (config) => {
      const confirm = config.buttons.find((button) => ["approve", "move"].includes(button.action));
      if (!confirm) return openParent(config);
      const elements = { overwrite1: { checked: approve } };
      return confirm.callback({}, { form: { elements } });
    };
    await move.onclick();
    const review = dialogs.at(-1);
    assert.ok(review.window.title.includes(english.Conflicts));
    assert.ok([b, other, english.ConflictHint].every((label) => review.content.includes(label)));
    assert.ok(!review.content.includes(a) && !review.content.includes(file));
    assert.ok(!review.content.includes('name="overwrite0"'));
    assert.ok(review.content.includes('name="overwrite1"'));
    assert.ok(!review.content.includes("checked"));
    assert.deepEqual(writes, []);
    assert.ok(errors[0].includes(english.ConfirmOverwrite));
    approve = true;
    await move.onclick();
    const final = dialogs.at(-1);
    assert.ok([a, b, file, other, english.Reuse, english.Approved].every((label) => final.content.includes(label)));
    assert.ok(!final.content.includes('name="overwrite'));
    assert.deepEqual(writes, [
      [a, savedA],
      [file, Uint8Array.of(0)],
      [b, savedB],
      [other, Uint8Array.of(0)],
    ]);
    assert.ok(viewport.rows.every((row) => row.hidden));
    assert.equal(existing.hidden, false);
    assert.equal(existing.box.disabled, false);
    assert.ok(move.disabled);
  } finally {
    hooks.closeFilePicker(otherApp);
  }
});

test("all collisions must be approved before even the first destination is overwritten", async () => {
  chooseBatch();
  files.set("worlds/test/notes 1.txt", new Uint8Array(100));
  files.set("worlds/test/second.txt", new Uint8Array(100));
  await render();
  const { move } = selectAll();
  nextAnswer = (config) => {
    const confirm = config.buttons.find((button) => button.action === "approve");
    const elements = { overwrite0: { checked: true }, overwrite1: { checked: false } };
    return confirm ? confirm.callback({}, { form: { elements } }) : openParent(config);
  };
  await move.onclick();
  assert.ok(errors[0].includes(english.ConfirmOverwrite));
  assert.deepEqual(writes, []);
});

test("sensitive names are checked across the entire batch before any deletion", async () => {
  app.target = "modules/demo";
  files = new Map(["asset.txt", "module.json"].map((name) => [app.target + "/" + name, new Uint8Array(80)]));
  viewport.rows = [...files.keys()].map((path) => new Row(path));
  await render();
  const { remove } = selectAll();
  nextAnswer = "confirm";
  await remove.onclick();
  assert.deepEqual(writes, []);
  assert.ok(dialogs[0].content.includes('name="confirmFile1"'));
  assert.ok(errors[0].includes(english.ConfirmName));
});

test("a partial batch reports the count and stops at the failed file", async () => {
  const other = chooseBatch();
  const last = folder + "/third.txt";
  files.set(last, new Uint8Array(61));
  viewport.rows.push(new Row(last));
  await render();
  const { remove } = selectAll();
  const upload = globalThis.foundry.applications.apps.FilePicker.upload;
  globalThis.foundry.applications.apps.FilePicker.upload = async (...args) => {
    if (args[2].name === "second.txt") return { error: "access" };
    return upload(...args);
  };
  nextAnswer = "confirm";
  await remove.onclick();
  assert.deepEqual(writes, [[file, Uint8Array.of(0)]]);
  assert.ok(errors[0].includes("1/3") && errors[0].includes(other));
  assert.deepEqual(
    viewport.rows.map((row) => row.hidden),
    [true, false, false],
  );
  assert.equal(remove.textContent, "Delete selected (2)");
});

test("cancel or close the conflict dialog, or cancel after approval, to preserve both files", async () => {
  const target = "worlds/test/notes 1.txt";
  const existing = new Uint8Array(49).fill(8);
  files.set(target, existing);
  await render();
  const { move } = selectAll();
  for (const decision of [null, "cancel", "approve"]) {
    nextAnswer = (config) => {
      const approve = config.buttons.find((button) => button.action === "approve");
      if (!approve) return openParent(config);
      if (decision !== "approve") return decision;
      return approve.callback({}, { form: { elements: { overwrite0: { checked: true } } } });
    };
    await move.onclick();
    assert.ok(dialogs.at(-1).window.title.includes(decision === "approve" ? english.Move : english.Conflicts));
    assert.equal(move.disabled, false);
    assert.deepEqual(writes, []);
    assert.deepEqual(files.get(target), existing);
    assert.equal(files.get(file).length, 80);
  }
  assert.deepEqual(errors, []);
});

test("a new collision after final confirmation stops with the destination path and no overwrite option", async () => {
  await render();
  const { move } = selectAll();
  const target = "worlds/test/notes 1.txt";
  const incoming = new Uint8Array(91).fill(77);
  nextAnswer = (config) => {
    const confirm = config.buttons.find((button) => button.action === "move");
    if (!confirm) return openParent(config);
    files.set(target, incoming);
    return confirm.callback({}, { form: { elements: {} } });
  };
  await move.onclick();
  const stop = dialogs.at(-1);
  assert.ok(stop.window.title.includes(english.MoveStopped));
  assert.ok(stop.content.includes(target) && stop.content.includes("0/1"));
  assert.equal(stop.buttons.length, 1);
  assert.deepEqual(writes, []);
  assert.deepEqual(files.get(target), incoming);
  assert.deepEqual(errors, []);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { translations as strings } from "./translations.js";
import { MODULE_ID } from "../src/scripts/constants.js";

const template = readFileSync("src/templates/file-cleanup.hbs", "utf8");

// Model the elements used by the settings controller, without a browser or host.
class Element {
  children = [];
  value = "";
  classList = { add() {}, remove() {} };
  setAttribute() {}
  addEventListener(type, cb) {
    this[type] = cb;
  }
  removeAttribute() {}
  replaceChildren(...items) {
    this.children = items;
  }
  get lastElementChild() {
    return this.children.at(-1);
  }
  get childElementCount() {
    return this.children.length;
  }
  append(...items) {
    this.children.push(...items);
  }
  cloneNode() {
    return new Element();
  }
  focus() {
    globalThis.document.activeElement = this;
  }
  click() {
    if (!this.disabled) return this.onclick();
  }
}

class Application {
  constructor() {
    const nodes = new Map([...template.matchAll(/class="(sd-\w+)"/g)].map(([, cls]) => ["." + cls, new Element()]));
    const roots = [...template.matchAll(/data-root="(\w+)"/g)].map(([, root]) =>
      Object.assign(new Element(), { dataset: { root } }),
    );
    this.element = nodes.get(".sd-picker");
    this.element.querySelector = (selector) => nodes.get(selector);
    this.element.querySelectorAll = (selector) => (selector === "[data-root]" ? roots : []);
  }
  async _prepareContext() {
    return {};
  }
  async _onRender() {}
}

test("English picker navigation, attachment lookup and confirmations", async () => {
  const localize = (key) => key.split(".").reduce((o, k) => o[k], strings);
  const files = new Map([
    ["modules/demo/clip.webp", new TextEncoder().encode("RIFF1234WEBP" + "a".repeat(75))],
    ["modules/demo/module.json", '{"id":"demo"}'],
    ["worlds/demo/chat/one note.pdf", "%PDF-1.4 example document"],
    ["worlds/demo/chat/one note.pdf.bak", "backup"],
    ["worlds/demo/chat/custom.woff2", "binary data"],
  ]);
  const writes = [];
  const messages = [];
  const dialogs = [];
  let answer = null;
  const DialogV2 = {
    async wait(config) {
      dialogs.push(config);
      assert.ok(config.modal && config.buttons[0].default);
      if (answer === null) return null;
      const elements = { confirmFile: { value: answer } };
      return config.buttons[1].callback({}, { form: { elements } });
    },
  };
  const types = { pdf: "application/pdf", webp: "image/webp", json: "application/json", woff2: "font/woff2" };
  const FilePicker = {
    async browse(source, target) {
      assert.equal(source, "data");
      assert.ok(!target.includes("systems"));
      const dirs = target === "modules" ? ["modules/demo", "systems/dnd5e"] : [];
      return { target, dirs, files: [...files.keys(), "systems/dnd5e/file.json"] };
    },
    async upload(source, folder, file) {
      const path = folder + "/" + file.name;
      assert.equal(source, "data");
      assert.ok(files.has(path));
      files.set(path, file);
      writes.push(path);
      return { path };
    },
  };
  Object.assign(globalThis, {
    game: { user: { role: 4, isGM: true }, i18n: { lang: "en", localize } },
    window: { location: new URL("https://test.invalid/prefix/game") },
    document: { createElement: () => new Element() },
    CONST: { USER_ROLES: { GAMEMASTER: 4 }, UPLOADABLE_FILE_EXTENSIONS: types, MEDIA_MIME_TYPES: Object.values(types) },
    foundry: {
      utils: { getRoute: (path) => "/prefix/" + path },
      applications: {
        api: { DialogV2, ApplicationV2: Application, HandlebarsApplicationMixin: (Base) => Base },
        apps: { FilePicker },
      },
    },
    ui: { notifications: { info: (text) => messages.push(text) } },
    fetch: async (url) => {
      const path = decodeURIComponent(new URL(url).pathname.slice("/prefix/".length));
      assert.ok(files.has(path));
      return new Response(files.get(path));
    },
  });

  const { FileCleanupApplication } = await import("../src/scripts/applications/file-cleanup.js");
  const app = new FileCleanupApplication();
  const context = await app._prepareContext({});
  for (const [, key] of template.matchAll(/\{\{localize labels\.(\w+)\}\}/g)) assert.ok(localize(context.labels[key]));
  await app._onRender(context, {});
  const get = (key) => app.element.querySelector(".sd-" + key);
  const rows = () => get("list").children.map((line) => line.lastElementChild);
  assert.equal(rows().length, 1);
  assert.ok(get("back").disabled);
  await rows()[0].click();
  assert.equal(rows().length, 2);
  await rows()[0].click();
  assert.match(dialogs[0].content, /clip.webp/);
  assert.equal(writes.length, 0);

  answer = "wrong";
  await rows()[1].click();
  assert.match(dialogs.at(-1).content, /name="confirmFile"/);
  assert.equal(get("status").textContent, strings[MODULE_ID].ConfirmName);
  assert.equal(writes.length, 0);
  answer = "module.json";
  await rows()[1].click();
  assert.deepEqual(writes, ["modules/demo/module.json"]);

  get("link").value = "https://test.invalid/prefix/worlds/demo/chat/one%20note.pdf?fresh=1";
  await get("go").click();
  assert.equal(writes.length, 1);
  assert.equal(rows().length, 1);
  const box = get("list").children[0].children[0];
  const remove = get("actions").children[0].children[0];
  assert.ok(remove.disabled);
  box.checked = true;
  box.onchange({ stopPropagation() {} });
  assert.equal(remove.disabled, false);
  await Promise.all([remove.click(), remove.click()]);
  assert.ok(dialogs.at(-1).content.includes("worlds/demo/chat/one note.pdf"));
  assert.ok(!dialogs.at(-1).content.includes('name="confirmFile"'));
  assert.ok(dialogs.at(-1).content.includes("application/pdf · 25 B → 1 B"));
  assert.ok(remove.disabled && box.disabled);
  assert.deepEqual(writes, ["modules/demo/module.json", "worlds/demo/chat/one note.pdf"]);

  await get("refresh").click();
  assert.equal(rows().length, 3);
  assert.ok(rows()[2].disabled);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(rows()[1].children[1].children[0].textContent, "1 B");
  assert.ok(rows()[1].disabled);
  answer = null;
  await rows()[0].click();
  assert.ok(dialogs.at(-1).content.includes("→ 1 B"));
  get("link").value = "systems/dnd5e/module.json";
  await get("go").click();
  assert.equal(get("status").textContent, strings[MODULE_ID].InvalidLink);
  assert.equal(messages.length, 2);
  assert.equal(writes.length, 2);
});

test("the settings picker can move a small file across roots using only listed folders", async () => {
  const localize = (key) => key.split(".").reduce((o, k) => o[k], strings);
  const from = "modules/demo/note.txt";
  const to = "worlds/test/cache/note.txt";
  const disk = new Map([
    [from, Uint8Array.of(7, 8, 9)],
    [to, Uint8Array.of(0)],
  ]);
  const dirs = ["modules/demo", "worlds/test", "worlds/test/cache", "systems/demo", "worlds/test/systems"];
  const steps = ["worlds", "worlds/test", "worlds/test/cache"];
  const writes = [];
  const FilePicker = {
    async browse(provider, folder) {
      assert.equal(provider, "data");
      assert.ok(!folder.includes("systems"));
      return { target: folder, files: [...disk.keys()], dirs };
    },
    async upload(provider, folder, file) {
      const path = folder + "/" + file.name;
      writes.push(path);
      disk.set(path, new Uint8Array(await file.arrayBuffer()));
      return { path };
    },
  };
  const DialogV2 = {
    async wait(config) {
      assert.ok(!config.content.includes("systems"));
      assert.ok(config.buttons[0].default);
      const action = (name) => config.buttons.find((button) => button.action === name);
      if (action("move")) {
        assert.ok(config.content.includes(to) && config.content.includes(from));
        assert.ok(config.content.includes(strings[MODULE_ID].SmallCopy));
        assert.ok(!config.content.includes('name="overwrite'));
        return action("move").callback({}, { form: { elements: {} } });
      }
      if (!steps.length) return action("choose").callback();
      const options = [...config.content.matchAll(/<option value="(\d+)">([^<]+)\/<\/option>/g)];
      const next = steps.shift();
      const selectedIndex = options.findIndex(([, , path]) => path === next);
      assert.ok(selectedIndex >= 0);
      return action("open").callback({}, { form: { elements: { folder: { selectedIndex } } } });
    },
  };
  Object.assign(globalThis, {
    game: { user: { role: 4, isGM: true }, i18n: { lang: "en", localize } },
    window: { location: new URL("https://test.invalid/game") },
    document: { createElement: () => new Element() },
    CONST: {
      USER_ROLES: { GAMEMASTER: 4 },
      UPLOADABLE_FILE_EXTENSIONS: { txt: "text/plain" },
      MEDIA_MIME_TYPES: ["text/plain"],
    },
    foundry: {
      utils: { getRoute: (path) => "/" + path },
      applications: {
        api: { DialogV2, ApplicationV2: Application, HandlebarsApplicationMixin: (Base) => Base },
        apps: { FilePicker },
      },
    },
    ui: { notifications: { info() {} } },
    fetch: async (url) => new Response(disk.get(new URL(url).pathname.slice(1))),
  });
  const { FileCleanupApplication } = await import("../src/scripts/applications/file-cleanup.js");
  const app = new FileCleanupApplication();
  await app._onRender(await app._prepareContext({}), {});
  const get = (key) => app.element.querySelector(".sd-" + key);
  await get("list").children[0].lastElementChild.click();
  const box = get("list").children[0].children[0];
  const move = get("actions").children[0].children[1];
  box.checked = true;
  box.onchange({ stopPropagation() {} });
  await move.click();
  assert.equal(get("status").textContent, "");
  assert.deepEqual(writes, [to, from]);
  assert.deepEqual(disk.get(to), Uint8Array.of(7, 8, 9));
  assert.deepEqual(disk.get(from), Uint8Array.of(0));
  assert.ok(box.disabled && move.disabled);
});

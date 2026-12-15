import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { placeholder } from "../src/scripts/media.js";

const template = readFileSync("src/templates/module-settings.hbs", "utf8");

// Model the elements used by the settings controller, without a browser or host.
class Element {
  children = [];
  value = "";
  classList = { add() {}, remove() {} };
  setAttribute() {}
  removeAttribute() {}
  replaceChildren(...items) { this.children = items; }
  get childElementCount() { return this.children.length; }
  append(...items) { this.children.push(...items); }
  cloneNode() { return new Element(); }
  focus() { document.activeElement = this; }
  click() { if (!this.disabled) return this.onclick(); }
}

class Application {
  constructor() {
    const nodes = new Map([...template.matchAll(/class="(sd-\w+)"/g)].map(([, cls]) => ["." + cls, new Element()]));
    const roots = [...template.matchAll(/data-root="(\w+)"/g)].map(([, root]) =>
      Object.assign(new Element(), { dataset: { root } })
    );
    this.element = nodes.get(".sd-picker");
    this.element.querySelector = (selector) => nodes.get(selector);
    this.element.querySelectorAll = (selector) => selector === "[data-root]" ? roots : [];
  }
  async _prepareContext() { return {}; }
  async _onRender() {}
}

for (const lang of ["en", "it"]) {
  test("picker navigation, attachment lookup and confirmations (" + lang + ")", async () => {
    const strings = JSON.parse(readFileSync("src/lang/" + lang + ".json", "utf8"));
    const localize = (key) => key.split(".").reduce((o, k) => o[k], strings);
    const files = new Map([
      ["modules/demo/clip.webp", new Uint8Array([...placeholder("webp"), 0])],
      ["modules/demo/module.json", '{"id":"demo"}'],
      ["worlds/demo/chat/one note.pdf", "%PDF-1.4 example document"],
      ["worlds/demo/chat/one note.pdf.bak", "backup"],
      ["worlds/demo/chat/custom.woff2", "binary data"],
    ]);
    const writes = [];
    const messages = [];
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
      game: { user: { role: 4, isGM: true }, i18n: { lang, localize } },
      window: { location: new URL("https://test.invalid/prefix/game") },
      document: { createElement: () => new Element() },
      CONST: { USER_ROLES: { GAMEMASTER: 4 }, UPLOADABLE_FILE_EXTENSIONS: types, MEDIA_MIME_TYPES: Object.values(types) },
      foundry: {
        utils: { getRoute: (path) => "/prefix/" + path },
        applications: {
          api: { ApplicationV2: Application, HandlebarsApplicationMixin: (Base) => Base },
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

    const { ModuleSettingsApplication } = await import("../src/scripts/applications/module-settings.js");
    const app = new ModuleSettingsApplication();
    const context = await app._prepareContext({});
    for (const [, key] of template.matchAll(/\{\{localize labels\.(\w+)\}\}/g)) assert.ok(localize(context.labels[key]));
    await app._onRender(context, {});
    const get = (key) => app.element.querySelector(".sd-" + key);
    const rows = () => get("list").children;
    assert.equal(rows().length, 1);
    assert.ok(get("back").disabled);
    await rows()[0].click();
    assert.equal(rows().length, 2);
    await rows()[0].click();
    assert.equal(document.activeElement, get("cancel"));
    await get("cancel").click();
    assert.equal(writes.length, 0);

    await rows()[1].click();
    assert.equal(get("sensitive").hidden, false);
    assert.ok(get("delete").disabled);
    get("filename").value = "wrong";
    get("filename").oninput();
    await get("delete").click();
    assert.equal(writes.length, 0);
    get("filename").value = "module.json";
    get("filename").oninput();
    await get("delete").click();
    assert.deepEqual(writes, ["modules/demo/module.json"]);

    get("link").value = "https://test.invalid/prefix/worlds/demo/chat/one%20note.pdf?fresh=1";
    await get("go").click();
    assert.equal(writes.length, 1);
    assert.equal(rows().length, 1);
    await rows()[0].click();
    assert.equal(get("file").textContent, "worlds/demo/chat/one note.pdf");
    assert.equal(get("sensitive").hidden, true);
    assert.equal(get("marker").hidden, true);
    await Promise.all([get("delete").click(), get("delete").click()]);
    assert.deepEqual(writes, ["modules/demo/module.json", "worlds/demo/chat/one note.pdf"]);

    await get("refresh").click();
    assert.equal(rows().length, 2);
    assert.ok(rows()[1].disabled);
    await rows()[0].click();
    assert.equal(get("marker").hidden, false);
    await get("cancel").click();
    get("link").value = "systems/dnd5e/module.json";
    await get("go").click();
    assert.equal(get("status").textContent, strings["foundryvtt-soft-delete"].InvalidLink);
    assert.equal(messages.length, 2);
    assert.equal(writes.length, 2);
  });
}

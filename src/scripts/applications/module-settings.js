import { MODULE_ID, MODULE_PATH, MODULE_TITLE, translationKey } from "../constants.js";
import { media, nameOf, parent, ROOTS } from "../media.js";
import { list, prepare, replace, requireGM, visibleFiles } from "../storage.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const t = (key) => game.i18n.localize(translationKey(key));

export class ModuleSettingsApplication extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: MODULE_ID + "-settings",
    classes: [MODULE_ID],
    tag: "section",
    position: { width: 520, height: "auto" },
    window: { title: MODULE_TITLE, icon: "fa-solid fa-trash-can", resizable: false },
  };

  static PARTS = {
    content: { template: MODULE_PATH + "/templates/module-settings.hbs" },
  };

  #folder = ROOTS[0];
  #entries = [];
  #ticket = null;
  #busy = false;

  async _prepareContext(options) {
    requireGM();
    const context = await super._prepareContext(options);
    const keys = ["Menu", "Modules", "Worlds", "Up", "Refresh", "Filter", "Hint", "Question", "Warning", "Cancel", "Delete"];
    return { ...context, labels: Object.fromEntries(keys.map((key) => [key, translationKey(key)])) };
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    const root = this.element.querySelector(".sd-picker");
    this.picker = root;
    this.#ticket = null;
    root.querySelectorAll("[data-root]").forEach((button) => {
      button.onclick = () => this.#run(() => this.#load(button.dataset.root));
    });
    this.#get("back").onclick = () => this.#run(() => this.#load(parent(this.#folder)));
    this.#get("refresh").onclick = () => this.#run(() => this.#load(this.#folder));
    this.#get("search").oninput = () => this.#draw();
    this.#get("cancel").onclick = () => this.#cancel();
    this.#get("delete").onclick = () => this.#run(() => this.#commit());
    await this.#run(() => this.#load(this.#folder));
  }

  #get(name) {
    return this.picker.querySelector(".sd-" + name);
  }

  async #run(action) {
    if (this.#busy) return;
    this.#busy = true;
    const root = this.picker;
    const status = this.#get("status");
    root.setAttribute("aria-busy", "true");
    this.#get("browse").inert = this.#get("confirm").inert = true;
    status.classList.remove("sd-error");
    status.textContent = t("Working");
    try {
      requireGM();
      await action();
      status.textContent = "";
    } catch (error) {
      status.classList.add("sd-error");
      status.textContent = error.message || t("ReadError");
    } finally {
      this.#busy = false;
      root.removeAttribute("aria-busy");
      this.#get("browse").inert = this.#get("confirm").inert = false;
      if (this.#ticket) this.#get("cancel").focus();
    }
  }

  async #load(folder) {
    this.#folder = folder;
    this.#entries = [];
    this.#get("search").value = "";
    this.#get("path").textContent = folder + "/";
    this.#get("back").disabled = ROOTS.includes(folder);
    this.picker.querySelectorAll("[data-root]").forEach((button) => {
      button.setAttribute("aria-pressed", String(folder.split("/")[0] === button.dataset.root));
    });
    this.#get("list").replaceChildren();
    const { folders, files, writable } = await list(folder);
    const visible = await visibleFiles(files);
    this.#entries = [
      ...folders.map((path) => ({ path, icon: "folder", folder: true })),
      ...visible.map((path) => ({ path, icon: media(path).kind, disabled: !writable })),
    ];
    this.#get("note").textContent = t(writable ? "Hint" : "NotWritable");
    this.#draw();
  }

  #draw() {
    const list = this.#get("list");
    const filter = this.#get("search").value.trim().toLowerCase();
    list.replaceChildren();
    for (const entry of this.#entries) {
      const name = nameOf(entry.path);
      if (!name.toLowerCase().includes(filter)) continue;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "sd-row" + (entry.folder ? "" : " sd-media");
      button.disabled = !!entry.disabled;
      button.title = entry.folder ? name : t("Review") + " " + name;
      button.setAttribute("aria-label", button.title);
      const icon = document.createElement("i");
      icon.className = "fa-solid fa-" + (entry.folder ? "folder" : "file-" + entry.icon);
      icon.setAttribute("aria-hidden", "true");
      const label = document.createElement("bdi");
      label.textContent = name;
      const action = icon.cloneNode();
      action.className = "fa-solid fa-" + (entry.folder ? "chevron-right" : "trash-can");
      button.append(icon, label, action);
      button.onclick = () => this.#run(() => entry.folder ? this.#load(entry.path) : this.#review(entry.path));
      list.append(button);
    }
    if (!list.childElementCount) {
      const empty = document.createElement("p");
      empty.textContent = t(filter ? "NoResults" : "Empty");
      list.append(empty);
    }
  }

  async #review(path) {
    const ticket = await prepare(path);
    this.#ticket = ticket;
    this.#get("file").textContent = ticket.path;
    const size = (n) => n ? n.toLocaleString(game.i18n.lang) + " B" : "?";
    this.#get("size").textContent = size(ticket.size) + " → " + size(ticket.newSize);
    this.#get("browse").hidden = true;
    this.#get("confirm").hidden = false;
  }

  #cancel() {
    this.#ticket = null;
    this.#get("confirm").hidden = true;
    this.#get("browse").hidden = false;
    this.#get("search").focus();
  }

  async #commit() {
    const ticket = this.#ticket;
    if (!ticket) return;
    this.#cancel();
    await replace(ticket);
    this.#entries = this.#entries.filter((entry) => entry.path !== ticket.path);
    this.#draw();
    ui.notifications.info(t("Done"));
  }
}

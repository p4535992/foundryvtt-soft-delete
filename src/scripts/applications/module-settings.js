import { MODULE_ID, MODULE_PATH, MODULE_TITLE, translationKey } from "../constants.js";
import { fileInfo, nameOf, parent, ROOTS, SMALL_FILE_LIMIT } from "../media.js";
import { list, locate, measureFiles, prepare, replace, requireGM } from "../storage.js";
import { refreshReplacement } from "./native-picker.js";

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
  #scan;

  async _prepareContext(options) {
    requireGM();
    const context = await super._prepareContext(options);
    const keys = [
      "Menu", "Modules", "Worlds", "Link", "Go", "Up", "Refresh", "Filter", "Hint",
      "Question", "Warning", "Critical", "Marker", "Cancel", "Delete",
    ];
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
    this.#get("go").onclick = () => this.#run(async () => {
      const { folder, match, listing } = await locate(this.#get("link").value);
      await this.#load(folder, match, listing);
    });
    this.#get("link").onkeydown = (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      event.stopPropagation();
      this.#get("go").click();
    };
    this.#get("filename").oninput = () => {
      this.#get("delete").disabled = this.#get("filename").value !== this.#ticket?.confirmation;
    };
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

  async #load(folder, match, listing) {
    this.#scan?.abort();
    this.#scan = new AbortController();
    this.#folder = folder;
    this.#entries = [];
    this.#get("link").value = "";
    this.#get("search").value = match ? nameOf(match) : "";
    this.#get("path").textContent = folder + "/";
    this.#get("back").disabled = ROOTS.includes(folder);
    this.picker.querySelectorAll("[data-root]").forEach((button) => {
      button.setAttribute("aria-pressed", String(folder.split("/")[0] === button.dataset.root));
    });
    this.#get("list").replaceChildren();
    const { folders, files, unsupported, writable } = listing ?? await list(folder);
    this.#entries = [
      ...folders.map((path) => ({ path, icon: "folder", folder: true })),
      ...files.map((path) => {
        const { kind } = fileInfo(path);
        const icon = ["image", "audio", "video", "pdf"].includes(kind) ? "file-" + kind : "file";
        return { path, icon, disabled: !writable };
      }),
      ...unsupported.map((path) => ({ path, icon: "file", disabled: true, unsupported: true })),
    ];
    this.#get("note").textContent = t("ShowAll") + (writable && !unsupported.length ? "" :
      " " + t(!writable ? "NotWritable" : "Unsupported"));
    this.#draw(match);
    const entries = this.#entries.filter((entry) => !entry.folder);
    void measureFiles(entries, this.#scan.signal, (entry, size) => {
      if (entry.verified) return;
      entry.size = size;
      this.#badge(entry);
    });
  }

  async _onClose(options) {
    this.#scan?.abort();
    await super._onClose(options);
  }

  #badge(entry) {
    if (!entry.badge || entry.size == null || entry.size >= SMALL_FILE_LIMIT) return;
    entry.badge.textContent = entry.size + " B";
    entry.badge.hidden = false;
    if (entry.size <= 1) {
      entry.button.disabled = true;
      entry.button.title = t("AlreadyEmpty");
      entry.button.setAttribute("aria-label", nameOf(entry.path) + " " + t("AlreadyEmpty"));
      entry.button.lastElementChild.className = "fa-solid fa-lock";
    }
  }

  #draw(exact) {
    const list = this.#get("list");
    const filter = this.#get("search").value.trim().toLowerCase();
    list.replaceChildren();
    for (const entry of this.#entries) {
      const name = nameOf(entry.path);
      if (exact && entry.path !== exact) continue;
      if (!name.toLowerCase().includes(filter)) continue;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "sd-row" + (entry.folder ? "" : " sd-asset");
      button.disabled = !!entry.disabled;
      const labelKey = entry.unsupported ? "Unsupported" : entry.disabled ? "NotWritable" : "Review";
      button.title = entry.folder ? name : t(labelKey) + " " + name;
      button.setAttribute("aria-label", button.title);
      const icon = document.createElement("i");
      icon.className = "fa-solid fa-" + entry.icon;
      icon.setAttribute("aria-hidden", "true");
      const label = document.createElement("bdi");
      label.textContent = name;
      const action = icon.cloneNode();
      action.className = "fa-solid fa-" + (entry.folder ? "chevron-right" : entry.disabled ? "lock" : "trash-can");
      button.append(icon, label, action);
      if (!entry.folder) {
        entry.badge = document.createElement("small");
        entry.badge.hidden = true;
        label.append(entry.badge);
        entry.button = button;
        this.#badge(entry);
      }
      if (!entry.disabled) {
        button.onclick = () => this.#run(() => entry.folder ? this.#load(entry.path) : this.#review(entry.path));
      }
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
    this.#get("size").textContent = ticket.type + " · " + size(ticket.size) + " → " + size(ticket.newSize);
    this.#get("sensitive").hidden = !ticket.confirmation;
    this.#get("filename").value = "";
    this.#get("filename").placeholder = ticket.confirmation;
    this.#get("delete").disabled = !!ticket.confirmation;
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
    const name = this.#get("filename").value;
    if (ticket.confirmation && name !== ticket.confirmation) throw new Error(t("ConfirmName"));
    this.#cancel();
    await replace(ticket, name);
    const entry = this.#entries.find((e) => e.path === ticket.path);
    if (entry) {
      entry.size = ticket.newSize;
      entry.verified = true;
      this.#badge(entry);
    }
    refreshReplacement(ticket.path);
    ui.notifications.info(t("Done"));
  }
}

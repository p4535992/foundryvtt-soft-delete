import { MODULE_ID, MODULE_TITLE, translationKey } from "../constants.js";
import { fileInfo, nameOf, parent, safePath, SMALL_FILE_LIMIT } from "../media.js";
import { isGM, measureFiles, prepare, replace } from "../storage.js";

const t = (key) => game.i18n.localize(translationKey(key));
const views = new Map();
const busy = new Set();
const hideSmall = () => game.settings.get(MODULE_ID, "hideSmall") !== false;
const hiddenClass = "soft-delete-hidden";
const rowClass = "soft-delete-entry";
const selector = '[data-action="pickFile"], .file[data-path], .file[data-file], .files li[data-path]';

function directory(app, context) {
  if (app.activeSource !== "data" || context.isS3 || context.isFolderPicker || app.type === "folder") return null;
  const raw = app.target ?? context.target ?? app.results?.target;
  const path = typeof raw === "string" && safePath(raw.replace(/\/$/, ""), true);
  if (!path || !path.includes("/")) return null;
  if (typeof context.target === "string" && safePath(context.target.replace(/\/$/, ""), true) !== path) return null;
  return path;
}

function child(folder, raw) {
  if (!raw || typeof raw !== "string") return null;
  const path = safePath(raw.includes("/") ? raw : folder + "/" + raw, true);
  return path && parent(path) === folder ? path : null;
}

// Match only ordinary file rows in the current folder. Never turn a favorite,
// a directory or a link into an upload destination.
function rowsFor(app, root, context, folder) {
  const paths = new Set();
  const files = Array.isArray(app.results?.files) ? app.results.files : context.files;
  for (const file of Array.isArray(files) ? files : []) {
    const path = child(folder, typeof file === "string" ? file : file?.path ?? file?.name);
    if (path) paths.add(path);
  }
  const rows = new Map();
  for (const item of root.querySelectorAll(selector)) {
    const row = item.closest("li.file, li[data-path], .file[data-path], .file[data-file]") ?? item;
    if (rows.has(row) || row.matches('.directory, .folder, [data-action="pickDirectory"]')) continue;
    const raw = row.dataset.path ?? row.dataset.file ?? item.dataset.path ?? item.dataset.file ?? item.dataset.name;
    const path = child(folder, raw);
    if (!path || (Array.isArray(files) && !paths.has(path))) continue;
    rows.set(row, { row, path });
  }
  return [...rows.values()];
}

function active(view) {
  return views.get(view.app) === view && directory(view.app, view.context) === view.folder;
}

function clearPicker(app) {
  const view = views.get(app);
  if (!view) return;
  views.delete(app);
  view.controller.abort();
  for (const { row, button } of view.entries) {
    button?.remove();
    row.classList.remove(hiddenClass, rowClass);
  }
}

function showSize(entry, size) {
  entry.size = size;
  entry.row.classList.toggle(hiddenClass, size < SMALL_FILE_LIMIT && hideSmall());
  if (entry.button) entry.button.disabled = size <= 1 || busy.has(entry.path);
}

// Do not change the Foundry results, upload handler or field bound to the picker.
// A later upload to the same path will be measured again on the next render.
export function refreshReplacement(path) {
  for (const view of views.values()) {
    if (!active(view)) continue;
    for (const entry of view.entries) {
      if (entry.path !== path) continue;
      entry.verified = true;
      showSize(entry, 1);
    }
  }
}

function escaped(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

async function confirmOverwrite(ticket) {
  const content = [
    "<p><strong>" + escaped(t("Question")) + "</strong></p>",
    '<p style="overflow-wrap:anywhere"><bdi dir="ltr">' + escaped(ticket.path) + "</bdi></p>",
    "<p>" + escaped(ticket.type) + " · " + (ticket.size ?? "?") + " B → 1 B</p>",
    "<p>" + escaped(t("Marker")) + "</p><p>" + escaped(t("Warning")) + "</p>",
  ];
  if (ticket.confirmation) {
    content.push("<p>" + escaped(t("Critical")) + "</p>",
      '<label>' + escaped(ticket.confirmation) + '<input name="confirmFile" autocomplete="off" spellcheck="false"></label>');
  }
  return foundry.applications.api.DialogV2.wait({
    window: { title: MODULE_TITLE },
    content: content.join(""),
    modal: true,
    rejectClose: false,
    buttons: [
      { action: "cancel", label: t("Cancel"), default: true },
      {
        action: "overwrite", label: t("Delete"), icon: "fa-solid fa-trash-can",
        callback: (_event, button) => ({
          confirmed: true,
          name: ticket.confirmation ? button.form.elements.confirmFile?.value ?? "" : "",
        }),
      },
    ],
  });
}

async function removeFile(view, entry) {
  const { path, button } = entry;
  if (!active(view) || busy.has(path) || button.disabled) return;
  busy.add(path);
  button.disabled = true;
  try {
    const ticket = await prepare(path);
    if (!active(view)) return;
    const answer = await confirmOverwrite(ticket);
    if (answer?.confirmed !== true || !active(view)) return;
    if (view.app.canUpload === false || view.context.canUpload === false) throw new Error(t("NotWritable"));
    await replace(ticket, answer.name);
    refreshReplacement(path);
    ui.notifications.info(t("Done"));
  } catch (error) {
    // Server errors can include untrusted text. Render them as plain text.
    ui.notifications.error(escaped(error.message || t("ReadError")));
  } finally {
    busy.delete(path);
    for (const current of views.values()) {
      for (const item of current.entries) {
        if (item.path === path && item.button) item.button.disabled = item.size != null && item.size <= 1;
      }
    }
  }
}

function addButton(view, entry) {
  const { row, path } = entry;
  const button = row.ownerDocument.createElement("button");
  button.type = "button";
  button.className = "soft-delete-button icon fa-solid fa-trash-can";
  button.title = t("SoftDelete") + " " + nameOf(path);
  button.setAttribute("aria-label", button.title);
  for (const type of ["pointerdown", "mousedown", "dblclick", "dragstart"]) {
    button.addEventListener(type, (event) => {
      event.stopPropagation();
      if (type === "dragstart") event.preventDefault();
    });
  }
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    return removeFile(view, entry);
  });
  entry.button = button;
  row.classList.add(rowClass);
  row.append(button);
}

export async function renderPicker(app, element, context = {}) {
  clearPicker(app);
  const folder = directory(app, context);
  if (!folder || !element?.querySelectorAll) return;
  const entries = rowsFor(app, element, context, folder);
  if (!entries.length) return;
  const view = { app, element, context, folder, entries, controller: new AbortController() };
  views.set(app, view);
  if (isGM() && app.canUpload !== false && context.canUpload !== false && app.results?.canUpload !== false) {
    for (const entry of entries) if (fileInfo(entry.path)) addButton(view, entry);
  }
  if (!hideSmall()) return;
  await measureFiles(entries, view.controller.signal, (entry, size) => {
    if (!entry.verified && active(view)) showSize(entry, size);
  });
}

export function registerNativePicker() {
  game.settings.register(MODULE_ID, "hideSmall", {
    name: translationKey("HideSmall"),
    hint: translationKey("HideSmallHint"),
    config: true, scope: "world", restricted: true, type: Boolean, default: true,
    onChange: () => {
      for (const view of [...views.values()]) {
        if (active(view)) void renderPicker(view.app, view.element, view.context);
      }
    },
  });
  Hooks.on("renderFilePicker", renderPicker);
  Hooks.on("closeFilePicker", clearPicker);
}

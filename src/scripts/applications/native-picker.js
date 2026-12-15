/**
 * Add scoped cleanup controls to the standard Foundry File Picker.
 * @module
 */

import { MODULE_ID, translationKey } from "../constants.js";
import { fileInfo, nameOf, parent, safePath, SMALL_FILE_LIMIT } from "../media.js";
import { isGM, measureFiles } from "../storage.js";
import { escaped, runAction, selectionBar } from "./actions.js";

const t = (key) => game.i18n.localize(translationKey(key));
const views = new Map();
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
    const path = child(folder, typeof file === "string" ? file : (file?.path ?? file?.name));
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
  view.selection?.bar.remove();
  for (const { row, button, box } of view.entries) {
    box?.remove();
    button?.remove();
    row.classList.remove(hiddenClass, rowClass);
  }
}

function showSize(entry, size) {
  entry.size = size;
  entry.row.classList.toggle(hiddenClass, size < SMALL_FILE_LIMIT && hideSmall());
  if (!entry.button) return;
  entry.button.disabled = entry.box.disabled = size <= 1;
  if (entry.box.checked && (entry.box.disabled || (size < SMALL_FILE_LIMIT && hideSmall()))) {
    entry.box.checked = false;
    entry.selection.update();
  }
}

// Do not change the Foundry results, upload handler or field bound to the picker.
// A later upload to the same path will be measured again on the next render.
function refreshReplacement(path, size = 1) {
  for (const view of views.values()) {
    if (!active(view)) continue;
    for (const entry of view.entries) {
      if (entry.path !== path) continue;
      entry.verified = true;
      showSize(entry, size);
    }
  }
}

function writable(view) {
  return view.app.canUpload !== false && view.context.canUpload !== false && view.app.results?.canUpload !== false;
}

/** Update matching source and destination rows after the action has been verified. */
export function refreshAction(ticket) {
  refreshReplacement(ticket.path);
  if (ticket.target) refreshReplacement(ticket.target, ticket.size);
}

async function applySelection(view, paths, moving) {
  if (!active(view) || !writable(view)) return;
  try {
    await runAction(paths, moving, () => active(view) && writable(view), refreshAction, view.selection.progress);
  } catch (error) {
    ui.notifications.error(escaped(error.message || t("ReadError")));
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
    if (!button.disabled) return applySelection(view, [path], false);
  });
  entry.button = button;
  row.classList.add(rowClass);
  entry.selection = view.selection;
  entry.box = view.selection.add(path);
  row.append(button, entry.box);
}

/** Decorate eligible local file rows and cancel outstanding work from previous renders. */
export async function renderPicker(app, element, context = {}) {
  clearPicker(app);
  const folder = directory(app, context);
  if (!folder || !element?.querySelectorAll) return;
  const entries = rowsFor(app, element, context, folder);
  if (!entries.length) return;
  const view = { app, element, context, folder, entries, controller: new AbortController() };
  views.set(app, view);
  const eligible = entries.filter((entry) => fileInfo(entry.path));
  if (isGM() && writable(view) && eligible.length) {
    const row = eligible[0].row;
    view.selection = selectionBar(row.ownerDocument, (paths, moving) => applySelection(view, paths, moving));
    const files = row.closest("ol.files, ul.files, .files");
    if (files && files !== element) files.before(view.selection.bar);
    else (element.querySelector(".window-content") ?? element).prepend(view.selection.bar);
    for (const entry of eligible) addButton(view, entry);
  }
  if (!hideSmall() && !view.selection) return;
  await measureFiles(entries, view.controller.signal, (entry, size) => {
    if (!entry.verified && active(view)) showSize(entry, size);
  });
}

/** Register the visibility preference and picker lifecycle hooks during init. */
export function registerNativePicker() {
  game.settings.register(MODULE_ID, "hideSmall", {
    name: translationKey("HideSmall"),
    hint: translationKey("HideSmallHint"),
    config: true,
    scope: "world",
    restricted: true,
    type: Boolean,
    default: true,
    onChange: () => {
      for (const view of [...views.values()]) {
        if (active(view)) void renderPicker(view.app, view.element, view.context);
      }
    },
  });
  Hooks.on("renderFilePicker", renderPicker);
  Hooks.on("closeFilePicker", clearPicker);
}

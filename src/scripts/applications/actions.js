/**
 * Share selection controls and confirmation dialogs between both file pickers.
 * @module
 */

import { MODULE_TITLE, translationKey } from "../constants.js";
import { nameOf, parent, ROOTS, SMALL_FILE_LIMIT } from "../media.js";
import { list, prepare, replace, requireGM } from "../storage.js";

const t = (key) => game.i18n.localize(translationKey(key));
let running = false;

/** Escape text for Foundry dialog and notification content. */
export function escaped(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/**
 * Controls shared by a file list and its action buttons.
 * @typedef {object} SelectionBar
 * @property {HTMLDivElement} bar - Toolbar to mount next to the file list.
 * @property {(path:string) => HTMLInputElement} add - Create a checkbox for one path.
 * @property {() => void} update - Recount selected files and enable eligible actions.
 * @property {(message:string) => void} progress - Display a progress message or clear it.
 */

/**
 * Build a selection toolbar for the current directory.
 * @param {Document} doc - Document that owns the picker.
 * @param {(paths:string[], moving:boolean) => Promise<void>} run - Review the selected files.
 * @returns {SelectionBar}
 */
export function selectionBar(doc, run) {
  const bar = doc.createElement("div");
  bar.className = "soft-delete-actions";
  const controls = new Map();
  const selected = () => [...controls].filter(([box]) => box.checked && !box.disabled).map(([, path]) => path);
  const buttons = ["DeleteSelected", "MoveSelected"].map((key) => {
    const button = doc.createElement("button");
    button.type = "button";
    button.onclick = (event) => {
      event?.stopPropagation();
      return run(selected(), key === "MoveSelected");
    };
    bar.append(button);
    return { button, key };
  });

  const status = doc.createElement("output");
  status.hidden = true;
  bar.append(status);

  /** Report work in progress and disable the action buttons until it finishes. */
  function progress(message) {
    status.hidden = !message;
    status.textContent = message || "";
    update();
  }

  /** Refresh the count and availability of both selection actions. */
  function update() {
    const count = selected().length;
    for (const { button, key } of buttons) {
      button.disabled = !status.hidden || count === 0;
      button.textContent = t(key) + " (" + count + ")";
    }
  }

  /** Attach a file path to a checkbox without triggering the native selection handler. */
  function add(path) {
    const box = doc.createElement("input");
    box.className = "soft-delete-select";
    box.type = "checkbox";
    box.title = t("Select") + " " + nameOf(path);
    box.setAttribute("aria-label", box.title);
    for (const event of ["pointerdown", "mousedown", "click", "dblclick", "input", "keydown", "dragstart"]) {
      box.addEventListener(event, (ev) => ev.stopPropagation());
    }
    box.onchange = (event) => {
      event.stopPropagation();
      update();
    };
    controls.set(box, path);
    return box;
  }
  update();
  return { bar, add, update, progress };
}

function dialog(title, content, buttons) {
  return foundry.applications.api.DialogV2.wait({
    window: { title: MODULE_TITLE + " · " + t(title) },
    content,
    modal: true,
    rejectClose: false,
    buttons: [{ action: "cancel", label: t("Cancel"), default: true }, ...buttons],
  });
}

// Use indices into this exact listing. Dialog values never supply a path.
async function destination(source, active) {
  let folder = source;
  while (active()) {
    const listing = await list(folder);
    if (!active()) return null;
    const root = ROOTS.includes(folder);
    const choices = [...new Set([...(root ? [] : [parent(folder)]), ...ROOTS, ...listing.folders])].filter(
      (path) => path !== folder,
    );
    const options = choices.map((path, i) => '<option value="' + i + '">' + escaped(path) + "/</option>");
    const content =
      "<p>" +
      escaped(t("DestinationHint")) +
      '</p><p><strong><bdi dir="ltr">' +
      escaped(folder) +
      "/</bdi></strong></p><label>" +
      escaped(t("Browse")) +
      '<select name="folder">' +
      options.join("") +
      "</select></label>";
    const buttons = [
      {
        action: "open",
        label: t("OpenFolder"),
        callback: (_event, button) => ({ index: button.form.elements.folder.selectedIndex }),
      },
    ];
    const usable = !root && listing.writable && folder.toLowerCase() !== source.toLowerCase();
    if (usable) {
      buttons.push({ action: "choose", label: t("UseFolder"), callback: () => ({ chosen: true }) });
    }
    const answer = await dialog("Move", content, buttons);
    if (answer?.chosen && usable) return folder;
    if (!Number.isInteger(answer?.index) || !choices[answer.index]) return null;
    folder = choices[answer.index];
  }
  return null;
}

// Keep collision approval separate from the final move confirmation.
// A marker never needs its own approval, even in a mixed selection.
async function reviewConflicts(tickets) {
  const conflicts = [...tickets.entries()].filter(([, ticket]) => ticket.conflict);
  if (!conflicts.length) return new Set();
  const content = ["<p><strong>" + escaped(t("ConflictHint")) + '</strong></p><ol class="soft-delete-review">'];
  for (const [i, ticket] of conflicts) {
    content.push(
      '<li><bdi dir="ltr">' + escaped(ticket.target) + "</bdi> (" + ticket.targetSize + " B)",
      "<p>" + escaped(t("Incoming")) + ' <bdi dir="ltr">' + escaped(ticket.path) + "</bdi> (" + ticket.size + " B)</p>",
      '<label><input type="checkbox" name="overwrite' + i + '"> ' + escaped(t("OverwriteExisting")) + "</label></li>",
    );
  }
  content.push("</ol><p>" + escaped(t("ConflictCancel")) + "</p>");
  const approved = await dialog("Conflicts", content.join(""), [
    {
      action: "approve",
      label: t("Approve"),
      callback: (_event, button) =>
        conflicts
          .filter(([i]) => button.form.elements["overwrite" + i]?.checked === true)
          .map(([, ticket]) => ticket.target),
    },
  ]);
  return Array.isArray(approved) ? new Set(approved) : null;
}

function confirmBatch(tickets, moving) {
  const content = [
    "<p><strong>" +
      escaped(t(moving ? "MoveQuestion" : "Question")) +
      " (" +
      tickets.length +
      ')</strong></p><ol class="soft-delete-review">',
  ];
  const nameField = (i) => (i ? "confirmFile" + i : "confirmFile");
  for (const [i, ticket] of tickets.entries()) {
    content.push(
      '<li><bdi dir="ltr">' + escaped(ticket.path) + "</bdi><br>",
      escaped(ticket.type) + " · " + (ticket.size ?? "?") + " B → 1 B",
    );
    if (moving) {
      content.push('<p>→ <bdi dir="ltr">' + escaped(ticket.target) + "</bdi></p>");
      if (ticket.conflict) {
        content.push("<strong>" + escaped(t("Approved")) + " (" + ticket.targetSize + " B)</strong>");
      } else {
        content.push(escaped(t(ticket.targetSize === null ? "Create" : "Reuse")));
      }
      if (ticket.size < SMALL_FILE_LIMIT) content.push("<p>" + escaped(t("SmallCopy")) + "</p>");
    }
    if (ticket.confirmation) {
      content.push(
        "<p>" +
          escaped(t("Critical")) +
          "</p><label>" +
          escaped(ticket.confirmation) +
          '<input type="text" name="' +
          nameField(i) +
          '" autocomplete="off" spellcheck="false"></label>',
      );
    }
    content.push("</li>");
  }
  content.push("</ol><p>" + escaped(t(moving ? "MoveWarning" : "Warning")) + "</p>");
  return dialog(moving ? "Move" : "SoftDelete", content.join(""), [
    {
      action: moving ? "move" : "overwrite",
      label: t(moving ? "ConfirmMove" : "Delete"),
      icon: moving ? "fa-solid fa-folder-open" : "fa-solid fa-trash-can",
      callback: (_event, button) => tickets.map((_, i) => button.form.elements[nameField(i)]?.value ?? ""),
    },
  ]);
}

// Check every approval before starting the batch. Stop on the first failure.
/** Review every selected path, collect explicit approvals and process the batch in order. */
export async function runAction(paths, moving, active, onSuccess, progress) {
  const files = [...new Set(paths)];
  if (running || !files.length || !active()) return;
  running = true;
  let completed = 0;
  let current = files[0];
  let folder = null;
  try {
    requireGM();
    const source = parent(files[0]);
    if (
      files.some((path) => parent(path) !== source) ||
      new Set(files.map((path) => path.toLowerCase())).size !== files.length
    )
      throw new Error(t("Blocked"));
    folder = moving ? await destination(source, active) : null;
    if (moving && !folder) return;
    const tickets = [];
    for (const path of files) {
      if (!active()) return;
      current = path;
      progress(t("Working") + " " + (tickets.length + 1) + "/" + files.length);
      tickets.push(await prepare(path, folder));
    }
    if (!active()) return;
    const approved = await reviewConflicts(tickets);
    if (!active() || !approved) return;
    for (const ticket of tickets) {
      current = ticket.path;
      if (ticket.conflict && !approved.has(ticket.target)) throw new Error(t("ConfirmOverwrite"));
    }
    const answers = await confirmBatch(tickets, moving);
    if (!active() || !Array.isArray(answers) || answers.length !== tickets.length) return;
    for (const [i, ticket] of tickets.entries()) {
      current = ticket.path;
      if (ticket.confirmation && answers[i] !== ticket.confirmation) throw new Error(t("ConfirmName"));
    }
    for (const [i, ticket] of tickets.entries()) {
      current = ticket.path;
      if (!active()) throw new Error(t("Inactive"));
      progress(t("Applying") + " " + (i + 1) + "/" + files.length);
      await replace(ticket, answers[i], { overwrite: approved.has(ticket.target), active });
      completed++;
      onSuccess(ticket);
    }
    ui.notifications.info(t(moving ? "Moved" : "Done") + " (" + completed + ")");
  } catch (error) {
    if (!moving && files.length === 1) throw error;
    const message = error.message || t("ReadError");
    const count = t("Completed") + " " + completed + "/" + files.length + ". ";
    if (folder && error.code === "DestinationChanged" && active()) {
      // A late conflict needs a new review. Never reuse an earlier approval.
      const target = folder + "/" + nameOf(current);
      await dialog(
        "MoveStopped",
        '<p><bdi dir="ltr">' + escaped(target) + "</bdi></p><p>" + escaped(count + message) + "</p>",
        [],
      );
      return;
    }
    throw new Error(count + current + " — " + message + (moving ? " " + t("CheckBoth") : ""), { cause: error });
  } finally {
    running = false;
    progress("");
  }
}

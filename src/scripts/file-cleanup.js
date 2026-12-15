import { MODULE_ID, translationKey } from "./constants.js";
import { FileCleanupApplication } from "./applications/file-cleanup.js";
import { registerNativePicker } from "./applications/native-picker.js";

/** Register the GM-only picker and extend the standard File Picker during init. */
export function registerFileCleanup() {
  registerNativePicker();
  game.settings.registerMenu(MODULE_ID, "picker", {
    name: translationKey("Menu"),
    label: translationKey("Open"),
    hint: translationKey("Hint"),
    icon: "fa-solid fa-folder-open",
    restricted: true,
    type: FileCleanupApplication,
  });
}

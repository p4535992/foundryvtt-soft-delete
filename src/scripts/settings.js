import { MODULE_ID, translationKey } from "./constants.js";
import { ModuleSettingsApplication } from "./applications/module-settings.js";

export function registerSettings() {
  game.settings.registerMenu(MODULE_ID, "picker", {
    name: translationKey("Menu"),
    label: translationKey("Open"),
    hint: translationKey("Hint"),
    icon: "fa-solid fa-folder-open",
    restricted: true,
    type: ModuleSettingsApplication,
  });
}

import { registerSettings } from "./scripts/settings.js";
import { registerNativePicker } from "./scripts/applications/native-picker.js";

Hooks.once("init", () => {
  registerSettings();
  registerNativePicker();
});

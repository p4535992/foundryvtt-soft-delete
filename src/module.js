/** Register only the module's own native settings menu. */
import { registerSettings } from "./scripts/settings.js";

Hooks.once("init", registerSettings);

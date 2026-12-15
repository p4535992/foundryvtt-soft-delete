import { readFileSync } from "node:fs";
import { renderLanguageSource } from "../build/identity.js";
import { MODULE_ID } from "../src/scripts/constants.js";

/** Render the authored namespace exactly as the production build does. */
export const translations = JSON.parse(
  renderLanguageSource(readFileSync("src/lang/en.json"), { moduleId: MODULE_ID }).toString("utf8"),
);

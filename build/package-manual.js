/**
 * Build the flat installation archive described by the Soft Delete README.
 * @module
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { PROJECT_ROOT, getModuleDirectory } from "./config.js";
import { collectModuleFiles, verifyModuleFiles } from "./verify-package.js";
import { decodeZip, encodeZip } from "./zip.js";

const { values } = parseArgs({ options: { check: { type: "boolean", default: false } } });
const target = path.join(PROJECT_ROOT, "module.zip");
const files = collectModuleFiles(getModuleDirectory());
const { manifest } = verifyModuleFiles(files);
const bytes = values.check ? fs.readFileSync(target) : encodeZip(files);
assert.deepEqual(decodeZip(bytes), files, "Run npm run package:manual to refresh module.zip.");
if (!values.check) fs.writeFileSync(target, bytes);
console.log("Verified manual ZIP for " + manifest.id + " " + manifest.version + " with " + files.size + " files.");

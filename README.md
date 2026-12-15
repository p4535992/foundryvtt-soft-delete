# Soft Delete for Foundry VTT 14

[Download module.zip](./module.zip) · [Install or update](#install-or-update) · [Delete files](#delete-one-or-more-files) · [Move files](#move-one-or-more-files) · [See hidden files](#see-hidden-files) · [Upload a replacement](#upload-a-replacement)

A Game Master can **soft-delete or move one or more files** from the standard File Picker or the separate picker in Module Settings. Both show a confirmation dialog before writing. Soft Delete uses Foundry's upload API to replace each source with a single zero byte at the same path. A move first copies the original into a different folder and verifies the entire copy.

The standard picker hides files smaller than 50 bytes by default. The Module Settings picker includes them. The filter only changes what you see.

> **Back up both locations first.** A one-byte placeholder cannot display an image, play a sound or preserve a document. Overwriting a real destination destroys its previous contents. A move leaves references pointing to the original path. There is no undo.

## Install or update

1. Sign in to GitHub with access to this private repository. Open [module.zip](./module.zip) and choose **Download raw file**. The GitHub source archive has a different layout.
2. Stop Foundry. If updating, back up your existing `foundryvtt-soft-delete` folder **outside** `Data/modules/`. Install into a fresh folder to avoid leftover files.
3. Extract the ZIP into `Data/modules/foundryvtt-soft-delete/`. The manifest must be at `Data/modules/foundryvtt-soft-delete/module.json`.
4. Start Foundry VTT 14. Enter the world as **Game Master**, enable **Soft Delete** in **Manage Modules**, save and reload if prompted.

Updates are manual. Installation requires no build tools or additional modules. The interface is in English.

## Delete one or more files

1. **Start with disposable files.** Upload two test files larger than 50 bytes to a writable folder in your world. Keep copies elsewhere.
2. Open the standard File Picker, choose **User Data** and navigate into `worlds/<world-id>/` or `modules/<module-id>/`. You can also use **Configure Settings → Module Settings → Soft Delete → Browse files**.
3. For one file, click its **trash button**. In the settings picker you can also click the file row. In the standard picker, clicking the rest of the row still selects the file for Foundry.
4. For a batch, tick the checkboxes next to the files in the current folder and click **Delete selected (N)**. The count shows how many you selected. The row's trash button always reviews that row alone.
5. Check every source path, MIME type and size change in the confirmation dialog. Scroll through the list for large batches. **Cancel** is the default. Closing the dialog before confirmation also leaves all files untouched.
6. If prompted, type the exact filename, including its extension. This protects package manifests and files in the package's top-level `data/` or `packs/` folders. **Changing essential files can prevent a world or module from loading.**
7. Click **Overwrite with 1 byte**. Each verified source disappears from the standard picker when the filter is enabled. Check the completion count and open the settings picker to see the same filenames with **1 B** badges.

## Move one or more files

1. In either picker, tick one or more files in the same folder and click **Move selected (N)**. For example, select `worlds/demo/uploads/map.webp`.
2. In **Navigate to**, choose a parent, root or child folder and click **Open folder**. Repeat until the bold current folder is the destination, for example `modules/my-assets/maps/`. The chooser only lists existing folders under `modules/` and `worlds/`.
3. Click **Use current folder**. This option appears inside a writable package folder different from the source. It uses the bold path. Changing the dropdown alone does not navigate.
4. If any real destination already exists, **Destination files already exist** pauses the entire batch. Compare the incoming and existing paths and sizes. **Cancel** is the default. Closing this dialog leaves both folders unchanged.
5. To proceed, tick **I agree to permanently overwrite this destination file** for each conflict and click **Allow overwrites**. This only opens the final review. If you want to skip a file, cancel, deselect it and start again. A missing approval stops the entire batch before any upload.
6. Review all source and destination paths. The filename stays the same. In the example the new path is `modules/my-assets/maps/map.webp`. Type any requested filenames exactly. You can still cancel here.
7. Click **Confirm move**. Keep the picker open until the completion count appears. Foundry uploads each original to the destination. Soft Delete reads back the full copy, compares every byte, rechecks the source, then uploads and verifies the one-byte source marker.
8. Refresh the destination folder to see new entries. Update any scenes, actors, playlists, chat links or other references that should use the new path. Soft Delete leaves those references unchanged.

| Destination at review | What the dialog requires |
| --- | --- |
| No matching file | Confirm the move to create it. |
| Exactly one byte with value `0x00` | Confirm the move to reuse the placeholder. |
| Any other existing file, including an empty file, a nonzero byte or a hidden file under 50 bytes | Tick that file's overwrite box and confirm the move. |
| Same folder, matching directory, ambiguous capitalization, or an unverifiable destination | Choose a different destination or resolve the conflict first. |

If an unexpected file appears or the destination changes after review, **Move stopped** identifies the affected path. Review the folder again before retrying. Earlier approvals expire.

A real file containing exactly one zero byte is indistinguishable from a placeholder. The module keeps no index of deleted names. A one-byte marker remains at each old path, so a simulated move keeps the original filename on disk. **Moving generally saves no space.** The server needs room for the copy before the source shrinks.

### If a batch stops

The module checks all approvals first, then processes the files one at a time. On the first error it stops and reports the number verified and the affected path. Completed changes stay in place. Check both locations before retrying.

- If the copy fails verification, the module skips the source overwrite. A destination upload may already have changed the target.
- If the source changes while being copied, the module leaves the changed source alone. The new copy may still exist.
- If the final one-byte upload fails or its response is lost, check the source on the host. The verified destination copy remains available.

## See hidden files

Go to **Configure Settings → Module Settings → Soft Delete → Browse files**. Choose **Modules** or **Worlds**, open the relevant folder and filter by name. This view includes all safe entries Foundry lists, regardless of size. Tiny files show a byte count when the server reports their size. Files of 0 or 1 byte cannot be shortened by Soft Delete.

The world setting **Hide files under 50 bytes in the standard File Picker** is on by default for all users. Turn it off and save to show small files in both pickers. This changes visibility only. It cannot restore overwritten contents.

| Size on disk | Standard picker with filter on | Module Settings picker |
| --- | --- | --- |
| 0–1 bytes | Hidden | Visible, overwrite disabled |
| 2–49 bytes | Hidden | Visible |
| 50 bytes or more | Visible | Visible |
| Size unavailable | Visible | Visible |

**The filter uses size alone.** A genuine 20-byte text file is hidden too. Only a file containing exactly one byte with value `0x00` qualifies for placeholder reuse. Older placeholders of 50 bytes or more remain visible. Upgrading does not rewrite existing files.

## Upload a replacement

Suppose you soft-delete `worlds/demo/uploads/map.webp` and later want to use that path again.

1. Open Foundry's standard File Picker and navigate to `worlds/demo/uploads/`. The old name can be hidden even though it still exists on disk.
2. Use Foundry's normal **Upload** control and choose a new local file named **map.webp**. Match the directory, spelling, capitalization and extension exactly.
3. When the server permits an overwrite, Foundry writes the new contents over the marker at that path. Server permissions and any native overwrite prompt still apply. A different name or directory leaves the original marker in place.
4. Refresh or reopen the picker. Soft Delete checks the current size again. Files of at least 50 bytes reappear automatically. Smaller uploads remain accessible through **Browse files** in Module Settings.
5. Reload a client that still shows a cached version. Existing references still point to the same path.

| Example | Size | Standard picker | Settings picker |
| --- | --- | --- | --- |
| Original map | 10 MiB | Visible | Visible |
| After confirmed soft delete | 1 B | Hidden | Visible |
| After uploading a new map with the same name | 2 MiB | Visible | Visible |

The module leaves the standard upload handler and Foundry's file listing intact. No permanent list of deleted names is stored. The filename remains on the host and a one-byte file can still occupy a full filesystem allocation block.

## Find a chat attachment

1. Copy the file link or image address from the message. A message permalink or Foundry document link does not identify a file.
2. In **Module Settings → Soft Delete → Browse files**, paste the address into **Path or local link copied from chat** and click **Open**. A relative path such as `worlds/demo/chat-media/map.webp` also works. The real folder depends on where the uploader saved it.
3. Check the exact match. **Open** only navigates. Click a file to review deletion or tick its checkbox to move it.

Soft Delete never scans chat or changes messages. It resolves same-server file URLs under the Foundry route prefix against the local folder listing. Links and paths outside the allowed folders are rejected.

## Scope and safeguards

- The actions are available to Game Masters only. Opening a folder, applying a filter and pasting a link never upload anything.
- Only files inside local `modules/<id>/` and `worlds/<id>/` folders are in scope. The module leaves system paths, core data, top-level `assets/`, S3, external URLs and directory pickers alone. Keep filesystem links to protected locations outside these folders. A client cannot inspect server-side symlinks.
- The extension must be in `CONST.UPLOADABLE_FILE_EXTENSIONS` and its MIME type in [CONST.MEDIA_MIME_TYPES](https://foundryvtt.com/api/v14/variables/CONST.MEDIA_MIME_TYPES.html). The server must also permit uploads to the folder. Unsupported or read-only entries have no trash button in the standard picker and show a lock in the settings picker.
- For a deletion, the module checks permissions, the directory listing, recognized media headers, metadata and up to 4 KiB of content. It compares the sample again after confirmation. Avoid simultaneous edits. Foundry uploads do not lock these files across the separate checks and writes.
- Moves need complete downloads through the browser. The module checks the source and existing destination contents before and after confirmation, using SHA-256 where Web Crypto is available and retaining bytes otherwise. An absent destination must also return HTTP 404. Large files can use significant bandwidth and browser memory. Use small batches.
- Each successful action replaces the source with exactly one zero byte (`0x00`) using [FilePicker.upload()](https://foundryvtt.com/api/v14/classes/foundry.applications.apps.FilePicker.html). The module verifies both the returned path and the byte stored there before reporting success. The server receives ordinary uploads. The module issues no filesystem move, rename or delete command.
- The standard picker uses [Foundry's application render hook](https://foundryvtt.com/api/v14/functions/hookEvents.renderApplicationV2.html). It checks local file sizes with up to four concurrent requests per view. When needed, it requests a short byte range. Uncertain sizes stay visible. A new render rechecks the files.

## Troubleshooting and recovery

- **I cannot find a file.** Try the module's **Browse files** view. Clear the name filter and click **Refresh**. A file the server does not list cannot be accessed by pasting a link.
- **There is no trash button.** Check your GM role, the source, the folder, the file type and upload permissions. Third-party pickers may use different layouts. The separate picker remains available in Module Settings.
- **Verification failed.** Check the file on the host before retrying. The write may already have succeeded. A renamed upload is never reported as a successful overwrite of the original path.
- **I need the original back.** Restore the backup under the same name and directory. For package or world files, stop Foundry before restoring from the host, then restart it. Reload clients if necessary.

## Development

The runtime lives in `src/`. The settings and directory structure are adapted from [p4535992/foundryvtt-module-template](https://github.com/p4535992/foundryvtt-module-template/tree/83ce0b4aa2298e3de4ab6fc64adbc0ba1c90affe).

1. Use Node.js 22+ and Python 3. No dependency installation is required.
2. Run `npm test` for the simulated Foundry API, picker and upload tests.
3. Keep the version in `package.json`, `src/module.json` and `src/scripts/constants.js` synchronized.
4. Run `npm run build` to recreate `module.zip`, then `npm run check` to test and compare the packaged files with the sources.
5. In a disposable Foundry 14 world, verify the standard picker in list and tile modes, cancellation, the 49/50-byte cutoff, the settings picker, a same-path re-upload and both batch actions. Try a move to an empty folder, a placeholder and a real collision. Cancel and verify both paths before testing an approved overwrite.

MIT license. See [LICENSE](LICENSE).

# Soft Delete for Foundry VTT 14

[Download module.zip](./module.zip) · [Install or update](#install-or-update) · [Use the standard File Picker](#use-the-standard-file-picker) · [See hidden files](#see-hidden-files) · [Upload a replacement](#upload-a-replacement)

Soft Delete adds a trash button to eligible files in Foundry's standard File Picker. A Game Master can reclaim space by replacing a file with **one byte** at the same path. The standard picker hides files smaller than 50 bytes by default. The separate picker in Module Settings shows the full list, including tiny files.

> **Back up the original first.** Confirming an overwrite permanently destroys the contents. A one-byte marker cannot display an image, play a sound or preserve a document. Anything still referencing the old path can break. There is no trash folder, recovery copy or undo button.

## Install or update

1. Sign in to GitHub with access to this private repository. Open [module.zip](./module.zip) and choose **Download raw file**. The GitHub source archive has a different layout.
2. Stop Foundry. If updating, back up your existing `foundryvtt-soft-delete` folder **outside** `Data/modules/`. Install into a fresh folder to avoid leftover files.
3. Extract the ZIP into `Data/modules/foundryvtt-soft-delete/`. The manifest must be at `Data/modules/foundryvtt-soft-delete/module.json`.
4. Start Foundry VTT 14. Enter the world as **Game Master**, enable **Soft Delete** in **Manage Modules**, save and reload if prompted.

Updates are manual. Installation requires no build tools or additional modules. The interface is in English.

## Use the standard File Picker

1. **Start with a disposable copy.** Upload a test file larger than 50 bytes to a writable folder in the active world. Keep a backup elsewhere.
2. Open Foundry's regular File Picker, choose **User Data** and navigate into `worlds/<world-id>/` or `modules/<module-id>/`. The GM sees a trash button on eligible file entries. Clicking the rest of the entry still selects it normally.
3. Click the **trash button**. Review the full path, MIME type and size change. **Cancel** is the default. Closing the confirmation also leaves the original alone.
4. For package manifests and files in the package's top-level `data/` or `packs/` folders, type the exact filename, including its extension. **Overwriting essential files can prevent a world or module from loading.**
5. Click **Overwrite with 1 byte**. Wait for **Verified a one-byte placeholder at the original path.** The entry disappears from the standard picker when the size filter is enabled.
6. Open the picker in Module Settings to check the same filename and its **1 B** badge. You can also check the size on the host.

Only a GM can use the overwrite action. Opening a folder, applying the size filter or pasting a link never writes to the server.

## See hidden files

Go to **Configure Settings → Module Settings → Soft Delete → Browse files**. Choose **Modules** or **Worlds**, open the relevant folder and filter by name. This view includes all safe entries Foundry lists, regardless of size. Tiny files show a byte count when the server reports their size. Files of 0 or 1 byte cannot be shortened by Soft Delete.

The world setting **Hide files under 50 bytes in the standard File Picker** is on by default for all users. Turn it off and save to show small files in both pickers. This changes visibility only. It cannot restore overwritten contents.

| Size on disk | Standard picker with filter on | Module Settings picker |
| --- | --- | --- |
| 0–1 bytes | Hidden | Visible, overwrite disabled |
| 2–49 bytes | Hidden | Visible |
| 50 bytes or more | Visible | Visible |
| Size unavailable | Visible | Visible |

**The filter uses size alone.** A genuine 20-byte text file is hidden too. The module never assumes a hidden file is safe to overwrite. Older placeholders of 50 bytes or more remain visible. Upgrading does not rewrite existing files.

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
3. Check the exact match. **Open** only navigates. Select an eligible file to review and confirm the overwrite.

Soft Delete never scans chat or changes messages. It resolves same-server file URLs under the Foundry route prefix against the local folder listing. Links and paths outside the allowed folders are rejected.

## Scope and safeguards

- Only files inside local `modules/<id>/` and `worlds/<id>/` folders are in scope. The module leaves system paths, core data, top-level `assets/`, S3, external URLs and directory pickers alone. Keep filesystem links to protected locations outside these folders. A client cannot inspect server-side symlinks.
- The extension must be in `CONST.UPLOADABLE_FILE_EXTENSIONS` and its MIME type in [CONST.MEDIA_MIME_TYPES](https://foundryvtt.com/api/v14/variables/CONST.MEDIA_MIME_TYPES.html). The server must also permit uploads to the folder. Unsupported or read-only entries have no trash button in the standard picker and show a lock in the settings picker.
- The module checks permissions, the directory listing, file metadata and up to 4 KiB of content before writing. It checks recognized media headers and compares the sample again after confirmation. Avoid simultaneous edits because this does not lock the file.
- Every supported type receives exactly one zero byte (`0x00`) using [FilePicker.upload()](https://foundryvtt.com/api/v14/classes/foundry.applications.apps.FilePicker.html). The module verifies both the returned path and the byte stored there before reporting success. It cannot move, rename or physically delete the server file.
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
5. In a disposable Foundry 14 world, verify the standard picker in list and tile modes, cancellation, the 49/50-byte cutoff, the settings picker, and a same-path re-upload before using real assets.

MIT license. See [LICENSE](LICENSE).

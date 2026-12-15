# Soft Delete for Foundry VTT 14

[Download module.zip](./module.zip) · [Install or update](#install-or-update) · [Try it step by step](#try-it-step-by-step) · [Restore a file](#restore-a-file)

Soft Delete helps a Game Master reclaim disk space one file at a time. It replaces the contents of a file in a module or world folder with a small placeholder. The file keeps its original name and location.

> **Back up the original first.** Overwriting is permanent. Soft Delete has no trash folder, recovery copy or undo button. Every world that uses the same path will see the replacement.

## Can Soft Delete move or rename a file?

No. Foundry VTT 14's public [FilePicker API](https://foundryvtt.com/api/v14/classes/foundry.applications.apps.FilePicker.html) supports browsing and uploading files. It exposes no operation for moving, renaming or deleting an existing server file. Uploading the original under a different name would create a second copy and leave the first one in place.

Soft Delete calls `FilePicker.upload()` with the **original folder and filename**. Only the uploaded contents change. If you need to move the original, use your host's file manager and update any Foundry references that use the old path.

### Example on disk

Suppose a scene uses `worlds/demo/uploads/map.webp`. After a successful overwrite, the scene still points to that path and will load a blank pixel when it fetches the image again.

| What you check | Before | After |
| --- | --- | --- |
| File path | `worlds/demo/uploads/map.webp` | `worlds/demo/uploads/map.webp` |
| File contents | Your map | A transparent 1 × 1 WebP |
| File size | 10 MiB in this example | 34 bytes |
| Standard Foundry file picker | Listed | Still listed |
| Soft Delete picker in this browser | Listed | Hidden after verification |

The change reduces the file size. The number of files on disk stays the same. A file can still occupy a full filesystem allocation block even if its contents are only a few bytes.

## Install or update

1. Sign in to GitHub with access to this private repository. Open [module.zip](./module.zip) and choose **Download raw file**. The GitHub source archive has a different layout.
2. Stop Foundry. If you are updating, move your existing `foundryvtt-soft-delete` folder outside `Data/modules/` as a backup. Extracting into a fresh folder prevents files from older versions from lingering.
3. Extract the ZIP into `Data/modules/foundryvtt-soft-delete/`. Check that the manifest is at `Data/modules/foundryvtt-soft-delete/module.json`.
4. Start Foundry VTT 14, open the world as **Game Master**, enable **Soft Delete** under **Manage Modules**, save and reload if prompted.
5. Open **Configure Settings → Module Settings → Soft Delete → Browse files**. This is the module's only entry point. Its interface is in English.

Updates are manual. Installation requires no build tools or additional modules.

## Try it step by step

1. **Prepare a disposable copy.** Use a small test file in a writable folder of your active world. Keep the original in a separate backup. For example, use `worlds/demo/uploads/test-map.webp` with your own world ID.
2. **Find the file.** Choose **Worlds** or **Modules**. Open the package and its subfolders. Use **Filter this folder** to narrow the list by name. The up arrow goes back one level.
3. **Review the selection.** Select the file. Check its complete path, MIME type and current and replacement sizes. If the replacement would be larger, you can cancel without writing anything.
4. **Try Cancel first.** Click **Cancel** and check that the file is unchanged. Select it again when you are ready.
5. **Confirm the overwrite.** If prompted, type the exact filename including its extension. Click **Overwrite file** once. Only this step writes to the server.
6. **Check the result.** Wait for **File replaced and verified.** The entry disappears from this picker. Check the original path in the standard picker or on the host to see the file that remains.

The extra filename prompt applies to `modules/<id>/module.json`, `worlds/<id>/world.json` and files under a package's top-level `data/` or `packs/` folders. **Overwriting essential data can prevent a module or world from loading.** Keep these files out of your first test.

## Find a chat attachment

1. Copy the file link or image address from the message. A message permalink or a Foundry document link does not identify a file.
2. Paste the address into **Path or local link copied from chat**. A relative path such as `worlds/demo/chat-media/map.webp` also works. The folder name is an example and depends on where the uploader saved the attachment.
3. Click **Open** or press Enter. Soft Delete checks the local folder listing and shows the exact match. This step only navigates.
4. Review the result and follow the confirmation steps above. Chat messages and links remain unchanged.

Soft Delete does not scan chat. It accepts same-server file URLs under the Foundry route prefix and local paths inside `modules/<id>/` or `worlds/<id>/`. Other locations, including `systems/`, top-level `assets/`, core data, S3, external links and embedded data URLs, are outside its scope.

## What replaces the original?

The picker checks the extension against `CONST.UPLOADABLE_FILE_EXTENSIONS` and its MIME type against `CONST.MEDIA_MIME_TYPES`. Foundry must allow overwrites in the selected folder. A lock marks a listed file that the picker cannot overwrite. Pasting a link cannot grant access to a file missing from the server listing.

| Eligible format | Replacement |
| --- | --- |
| Images, audio and video with dedicated placeholders | A tiny image, a silent clip or a black frame |
| PDF | One blank page |
| JSON, YAML and YML | An empty object, `{}` |
| XML | A single `<empty/>` element |
| TXT, Markdown, CSV and TSV | A newline |
| glTF, GLB, OBJ and MTL | An empty scene or a comment |
| Other eligible formats, including some fonts | A single zero byte. The picker warns that the file will no longer be usable. |

## How verification works

1. The module checks the GM role, the local folder and the exact file returned by `FilePicker.browse()`. It rejects unsafe paths, including traversal segments and encoded separators.
2. It reads up to 4 KiB and available file metadata. For media with dedicated placeholders, it also checks the file header.
3. After confirmation it checks the listing, permissions, metadata and sample again. It stops if it detects a change. The file is not locked, so avoid concurrent edits.
4. It uploads the replacement under the original name and checks that Foundry returned the requested path. It reads back the size and contents before reporting success.
5. The browser remembers which paths to hide. On refresh the picker verifies the replacement again. If a different file appears at that path, the picker shows it again. Clearing browser storage can make placeholders visible again.

The browser cannot inspect server-side symbolic links. Keep links to protected directories outside the allowed folders. See the [storage code](src/scripts/storage.js) for the checks.

## Restore a file

1. Stop Foundry and locate the original in your backup.
2. Restore it to the exact original path and filename.
3. Restart Foundry, reopen **Browse files** and click **Refresh**. Reload any clients that still show cached content.

If an upload reports a verification error, inspect the file on the host before retrying. The write may already have succeeded. If the original asset returns after a package update, the update may have reinstalled a bundled file.

## Development

The runtime lives in `src/`. The project follows the settings and directory structure of [p4535992/foundryvtt-module-template](https://github.com/p4535992/foundryvtt-module-template/tree/83ce0b4aa2298e3de4ab6fc64adbc0ba1c90affe).

1. Use Node.js 22+ and Python 3. No dependency installation is required.
2. Run `npm test` for the simulated Foundry API and picker tests.
3. Keep the version in `package.json`, `src/module.json` and `src/scripts/constants.js` synchronized.
4. Run `npm run build` to recreate `module.zip`, then `npm run check` to test and compare the packaged files with the sources.
5. Test cancellation, path restrictions, attachment lookup and an overwrite with disposable files on a Foundry VTT 14 instance.

MIT license. See [LICENSE](LICENSE).

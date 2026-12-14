# Soft Delete for Foundry VTT 14

A GM can reclaim space by replacing an individual image, audio track or video with a tiny file in the same format. The picker is available only in this module’s settings. It leaves the standard Foundry file browsers unchanged.

**Overwriting permanently destroys the original content.** The filename remains on disk. A backup is the only way to recover the original. Other worlds or documents that use the path will also see the replacement.

## Install

1. Sign in to GitHub and download [module.zip](./module.zip) using **Download raw file**. This private repository requires an authenticated download.
2. With Foundry stopped, extract the archive to `Data/modules/foundryvtt-soft-delete/`. The `module.json` file must be directly inside that folder.
3. Restart Foundry. To update the module, install the new archive manually.

## Use

1. Enable **Soft Delete** in the world and sign in as the Game Master.
2. Open **Configure Settings → Module Settings → Soft Delete → Browse files**.
3. Choose **Modules** or **Worlds**. Open a folder, filter by name, and select one media file.
4. Check the full path and file sizes. Select **Cancel** to keep the original or **Overwrite file** to replace it permanently.

For a first test, use a disposable copy in a writable folder in the current world. Check the file on disk after confirming. The picker hides verified replacements on this browser. Reusing the same path for different content makes it visible again after refresh. Other File Pickers still display the filename. A cached image in the game may remain visible until the client reloads.

## Scope and limitations

- Local Foundry `data` only. Navigation starts at `modules/` or `worlds/`. A file must be inside a module or world subdirectory. System paths, core data, S3, external URLs, path traversal and ambiguous encoded names are excluded.
- Only typed media with a recognized extension, Foundry media MIME type and compatible header can be selected. JSON, scripts, databases, PDFs, arbitrary files and directories cannot be overwritten.
- Supported images include APNG, AVIF, BMP, GIF, JPEG, PNG, SVG, TIFF and WebP. Audio includes AAC, FLAC, M4A, MIDI, MP3, OGG, Opus and WAV. Video includes M4V, MP4, OGV and WebM. Foundry must allow the specific format and destination.
- The module uses the core `FilePicker.browse` and `FilePicker.upload` methods. Normal server permissions apply. Some modules and other worlds may prohibit uploads. Updating a package may restore the assets it ships.
- Immediately before upload, Soft Delete checks the listing, available file metadata and first 4 KiB again. It verifies the returned path and replacement bytes before reporting success. These checks do not lock the file. Avoid simultaneous edits.
- The module does not scan for references. Keep system directories outside the allowed folders and avoid filesystem aliases or symlinks into protected data. The browser cannot resolve server-side filesystem links.
- No global File Picker patches, privileged sockets, background cleanup or external services. Available in English and Italian.

## Installazione e uso in italiano

Scarica [module.zip](./module.zip) da GitHub con il tuo account. A Foundry spento, estrai lo ZIP in `Data/modules/foundryvtt-soft-delete/`. Riavvia Foundry, attiva il modulo e apri **Configura impostazioni → Impostazioni dei moduli → Soft Delete → Sfoglia file** come Game Master. Seleziona un file in **Moduli** o **Mondi** e verifica il percorso. **Sovrascrivi file** sostituisce definitivamente il contenuto. Rimane un piccolo file con lo stesso nome. Conserva una copia di sicurezza.

## Development

The runtime lives in `src/`. It uses native ES modules and scoped CSS and needs no bundler. The settings application and file layout are adapted from [p4535992/foundryvtt-module-template](https://github.com/p4535992/foundryvtt-module-template/tree/83ce0b4aa2298e3de4ab6fc64adbc0ba1c90affe).

Use Node.js 22+ for `npm test` and Python 3 for packaging. No package installation is needed. Run `npm run build` after editing runtime files, then `npm run check` to validate the tests and archive. Keep `module.zip`, the manifest, package version and constants in sync. The private build omits public installer and automatic update URLs.

MIT license. See [LICENSE](LICENSE).

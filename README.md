# Soft Delete

Uploading a large map or video by mistake can fill the server's disk. Many Game Masters can upload files through Foundry but have no access to the server's file system to remove them.

> **[Foundry VTT issue #10452 — Delete files from world](https://github.com/foundryvtt/foundryvtt/issues/10452#issuecomment-1964622309)**
>
> The Foundry team confirmed that it deliberately left file deletion out of the user interface.

Soft Delete lets Game Masters reclaim space directly from the File Picker without server access or technical expertise. It replaces each selected file's contents with a single byte, keeping the original name and path.

**Back up your files first. Overwrites are permanent.**

## Installation

Extract `module.zip` into `Data/modules/foundryvtt-soft-delete/`, then enable **Soft Delete** in **Manage Modules**.

## How the placeholder works

Suppose you delete `worlds/demo/uploads/map.webp`.

1. Soft Delete overwrites the image with a single zero byte (`0x00`) and verifies the result. The name, extension and folder stay the same, but the original contents are gone.
2. The standard File Picker hides files under 50 bytes by default, including genuine small files. Open **Module Settings → Soft Delete → Browse files** to see `map.webp` with a **1 B** badge.
3. To reuse the path, click **Upload** in `worlds/demo/uploads/` and choose a new `map.webp`. The new file replaces the placeholder. If it is at least 50 bytes, it reappears when you refresh the picker.

## Delete files

In the File Picker, open **User Data** and choose a folder inside `modules/<id>/` or `worlds/<id>/`.

Click the trash icon next to one file, or select several files and click **Delete selected**.

Review the paths and type the exact filename if prompted. Click **Overwrite with 1 byte** to confirm, or **Cancel** to leave all files unchanged.

## Moving files

Select the files, click **Move selected**, open the destination folder and click **Use current folder**.

Soft Delete automatically reuses a matching one-byte `0x00` placeholder. Any other file with the same name pauses the move until you approve each overwrite or cancel.

After you click **Confirm move**, Soft Delete copies each file and verifies the copy byte for byte before replacing the source with a placeholder. Update any links that still point to the old path.

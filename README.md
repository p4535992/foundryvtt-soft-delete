# Soft Delete

Game Masters can delete or move one or more files from Foundry's File Picker. Both actions leave a one-byte placeholder at the original path.

**Back up your files first. Overwrites are permanent.**

## Installation

Extract `module.zip` into `Data/modules/foundryvtt-soft-delete/`, then enable **Soft Delete** in **Manage Modules**.

## How the placeholder works

In the File Picker, open **User Data** and choose a folder inside `modules/<id>/` or `worlds/<id>/`. Suppose you want to delete `worlds/demo/uploads/map.webp`.

1. Click the trash icon next to `map.webp`, or tick several files and click **Delete selected**.
2. Review the paths and click **Overwrite with 1 byte**.
3. Soft Delete overwrites each file with a single zero byte (`0x00`) and verifies the result. The name, extension and folder stay the same, but the original contents are gone.
4. The standard File Picker hides files under 50 bytes by default, including genuine small files. Open **Module Settings → Soft Delete → Browse files** to see `map.webp` with a **1 B** badge.

To reuse the path, click **Upload** in `worlds/demo/uploads/` and choose a new `map.webp`. The new file replaces the placeholder. If it is at least 50 bytes, it reappears when you refresh the picker.

## Moving files

Select the files, click **Move selected**, open the destination folder and click **Use current folder**.

Soft Delete automatically reuses a matching one-byte `0x00` placeholder. Any other file with the same name pauses the move until you approve each overwrite or cancel.

After you click **Confirm move**, Soft Delete copies each file and verifies the copy byte for byte before replacing the source with a placeholder. Update any links that still point to the old path.

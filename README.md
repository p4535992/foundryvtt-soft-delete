# Soft Delete for Foundry VTT 14

Game Masters can delete or move files directly from the File Picker. Both actions leave a one-byte placeholder at the original path.

**Back up your files first. Overwrites are permanent.**

## Installation

Extract `module.zip` into `Data/modules/foundryvtt-soft-delete/`, then enable **Soft Delete** in **Manage Modules**.

## How to use

In the File Picker, open **User Data** and select one or more files inside `modules/<id>/` or `worlds/<id>/`.

- **Delete selected** replaces each file with a placeholder after you confirm. For a single file, you can also click the trash icon.
- **Move selected** copies each file to the folder you choose and verifies the copy before replacing the original. Update any links to the old path.

Moves reuse placeholders automatically. If another file has the same name, the move pauses for your approval.

The File Picker hides files under 50 bytes by default. To see them, open **Module Settings → Soft Delete → Browse files**.

# Soft Delete changelog

## [Unreleased]

## [14.3.0] - 2026-12-15

### Added

- Game Masters can select multiple files and review every path before overwriting the originals with one-byte placeholders.
- Moves verify the full destination copy before replacing the source. A separate dialog asks for permission to overwrite each conflicting file.
- The settings picker shows small files hidden in the standard File Picker and accepts local attachment paths.

### Changed

- Soft Delete uses the Foundry module template for its build, checks and release packages. The File Picker still limits writes to local module and world folders.

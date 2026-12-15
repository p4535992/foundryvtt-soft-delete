# Verification

## Local checks

Run `npm ci` with Node.js 24, then `npm run check`. The Soft Delete tests cover both pickers, permission changes, single and multiple confirmations, conflicts, failed transfers and byte-level verification. The tests use simulated Foundry services. Live verification requires a disposable world with a GM and a player.

The validation gates for this release include:

- ESLint for JavaScript and a source-contract check for JSON, the three identity files, literal constants, version equality, and the placeholder translation layout.
- Prettier formatting checks using the repository's configuration.
- Behavioral tests with the built-in Node test runner for API readiness, native query registration, caller authorization, per-user results, guarded socket alias serialization, and targeted identity changes.
- Compatibility-proxy tests for instance-method signatures, handler registration and ownership, variadic arguments, return values, recipient selection, and background broadcast errors.
- Release tests for tag creation, stable and prerelease policies, interrupted uploads, draft recovery, and publication guards.
- A production Vite build and distribution validation, including structural language namespaces, injected Sass identity, and reusable settings resources.
- An isolated release build, exact-tag manifest validation, ZIP layout and checksum checks, and byte-for-byte comparison of both manifest copies.

Publication uses the explicit version entered in the Create Release workflow and requires its exact dated changelog entry. Source manifest, package, and literal MODULE_VERSION remain synchronized for development builds; release packaging stamps the selected version only into generated artifacts. Tags use strict, unprefixed SemVer. The stable channel rejects prerelease suffixes; the prerelease channel requires one.

Run `npm run check` before preparing a release. It builds the module, compiles declared source packs in a temporary directory, and verifies the combined distribution. The check leaves development compendiums in place. The GitHub Check workflow uses the same command. The Create Release workflow repeats these checks for both channels and verifies the uploaded module.json and module.zip before publishing the release.

The `SocketlibProxy` tests exercise cached access and shared readiness, registration ownership, handler names and function-reference lookup, strict caller authorization, frozen sender context, variadic JSON arguments, and preservation of `undefined` results. They also cover current-GM selection, recipient filtering without input mutation, broadcasts that do not await handlers, background error reporting, and lifecycle cleanup.

These controlled tests validate the adapter contract without emulating all socketlib behavior or establishing real Foundry delivery. The native payload/options API and per-user result map remain separate from compatibility broadcasts. Use the [migration guide](socketlib-migration.md) when choosing the interface and interpreting its promises.

## File Picker checks in a disposable world

1. Open a local world folder with a GM and confirm a player cannot use the cleanup controls.
2. Upload disposable files of 49 and 50 bytes. Check the visibility threshold and the unfiltered settings picker.
3. Cancel a batch, then confirm one deletion and inspect the source marker. Upload a replacement under the same name.
4. Move copies into another eligible folder. Test a new name, a one-byte placeholder and an actual conflict. Cancel the conflict dialog before testing explicit overwrite approval.
5. Check the destination bytes, source markers and existing document references. Repeat the [runtime smoke tests](runtime.md) and [adapter checks](socketlib-migration.md#runtime-validation).

Record the tested Foundry build and client roles when completing live verification.

"""Build the installable ZIP from the runtime sources. Python 3, no dependencies."""
from io import BytesIO
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo
import argparse

parser = argparse.ArgumentParser()
parser.add_argument("--check", action="store_true", help="Check the tracked archive without modifying it")
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
src = root / "src"
archive = root / "module.zip"
entries = {"LICENSE": (root / "LICENSE").read_bytes()}
for path in sorted(src.rglob("*")):
    if path.is_symlink():
        raise SystemExit(f"Unsupported symlink: {path}")
    if path.is_file() and path.suffix in {".js", ".css", ".hbs", ".json"}:
        entries[path.relative_to(src).as_posix()] = path.read_bytes()

if args.check:
    with ZipFile(archive) as package:
        if sorted(package.namelist()) != sorted(entries) or any(
            package.read(name) != data for name, data in entries.items()
        ):
            raise SystemExit("module.zip differs from the runtime sources. Run npm run build.")
    print("All packaged files match the source.")
else:
    output = BytesIO()
    with ZipFile(output, "w") as package:
        for name, data in entries.items():
            entry = ZipInfo(name)
            entry.external_attr = 0o100644 << 16
            entry.create_system = 3
            package.writestr(entry, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    archive.write_bytes(output.getvalue())
    print(f"Packaged {len(entries)} files in {archive.name} ({archive.stat().st_size} bytes).")

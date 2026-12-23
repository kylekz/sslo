"""Unpacks the game files in content/ into work/, and writes the server's .env."""

import re
import shutil
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CONTENT = ROOT / "content"
APP = ROOT / "work/app"
FAN = ROOT / "work/fan"
SERVER_ENV = ROOT / "apps/server/.env"


def find(pattern: str) -> Path:
    matches = list(CONTENT.glob(pattern))
    if len(matches) != 1:
        sys.exit(f"expected one {pattern} in content/, found {len(matches)}")
    return matches[0]


def extract(archive: Path, target: Path) -> None:
    # Python's extractall strips absolute paths and "..", so untrusted archives stay inside the target
    with zipfile.ZipFile(archive) as files:
        files.extractall(target)
    print(target.relative_to(ROOT))


def unpack_game(xapk: Path) -> None:
    extract(xapk, APP)
    extract(APP / "com.dalcomsoft.sslo.apk", APP / "base")
    extract(APP / "config.arm64_v8a.apk", APP / "arm64")


def unpack_fan_build(apk: Path) -> None:
    """This build carries the data tables, songs and images that the original downloads."""
    with zipfile.ZipFile(apk) as files:
        for name, target in {"server_bundle": "bundle", "asiudgasg": "cache"}.items():
            archive = FAN / f"{name}.zip"
            archive.parent.mkdir(parents=True, exist_ok=True)
            with files.open(f"assets/ss/{name}.zip") as source, archive.open("wb") as copy:
                shutil.copyfileobj(source, copy)
            extract(archive, FAN / target)
            archive.unlink()


def write_server_env() -> None:
    """The game encrypts its requests with the first of the 32-character keys in this library."""
    library = (APP / "arm64/lib/arm64-v8a/libssnative.so").read_bytes()
    key = re.search(rb"(?<![!-~])[!-~]{32}(?=\0)", library)
    if key is None:
        sys.exit("no key in libssnative.so")
    SERVER_ENV.write_text(f"SSLO_AES_KEY={key[0].decode()}\n")
    print(SERVER_ENV.relative_to(ROOT))


if __name__ == "__main__":
    unpack_game(find("*LOONA*.xapk"))
    unpack_fan_build(find("build11*.apk"))
    write_server_env()

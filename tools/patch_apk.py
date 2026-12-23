"""Points the game at a replacement server and re-signs it.

Usage: patch_apk.py <game.xapk> <server-url> <output-dir>
Needs JAVA_HOME and ANDROID_HOME (with build-tools installed).
"""

import os
import subprocess
import sys
import zipfile
from pathlib import Path

BASE_APK = "com.dalcomsoft.sslo.apk"
KEY_VAULT = "assets/bin/Data/b2b985fc229831f4183e8e523e2879de"
MANIFEST_HEAD = b"https://s3.ap-northeast-2.amazonaws.com/superstar-loona/version/"
KEYSTORE_PASSWORD = "android"


def replacement_url(server_url: str) -> bytes:
    """Unity stores string lengths, so the new address is padded to the old one's length."""
    url = server_url.rstrip("/").encode() + b"/version/"
    padding = len(MANIFEST_HEAD) - len(url)
    if padding < 0:
        sys.exit(f"server URL is {-padding} characters too long")
    return url if padding == 0 else url + b"_" * (padding - 1) + b"/"


def patch(source: Path, target: Path, server_url: str) -> None:
    with zipfile.ZipFile(source) as old, zipfile.ZipFile(target, "w") as new:
        for entry in old.infolist():
            if entry.filename.startswith("META-INF/") and entry.filename.endswith((".SF", ".RSA", ".MF")):
                continue
            data = old.read(entry)
            if entry.filename == KEY_VAULT:
                if data.count(MANIFEST_HEAD) != 1:
                    sys.exit("manifest address not found, is this version 3.12.4?")
                data = data.replace(MANIFEST_HEAD, replacement_url(server_url))
            new.writestr(entry, data, compress_type=entry.compress_type)


def sign(unsigned: Path, signed: Path, keystore: Path, build_tools: Path) -> None:
    aligned = unsigned.with_suffix(".aligned")
    subprocess.run([build_tools / "zipalign", "-f", "-p", "4", unsigned, aligned], check=True)
    subprocess.run(
        [build_tools / "apksigner", "sign", "--ks", keystore, "--ks-pass", f"pass:{KEYSTORE_PASSWORD}", "--out", signed, aligned],
        check=True,
    )
    aligned.unlink()
    unsigned.unlink()


def create_keystore(keystore: Path) -> None:
    subprocess.run(
        [Path(os.environ["JAVA_HOME"]) / "bin/keytool", "-genkeypair", "-keystore", keystore, "-storepass", KEYSTORE_PASSWORD]
        + ["-alias", "sslo", "-keyalg", "RSA", "-validity", "10000", "-dname", "CN=sslo"],
        check=True,
    )


def main(xapk: Path, server_url: str, output: Path) -> None:
    build_tools = max((Path(os.environ["ANDROID_HOME"]) / "build-tools").iterdir())
    output.mkdir(parents=True, exist_ok=True)
    keystore = output / "debug.keystore"
    if not keystore.exists():
        create_keystore(keystore)
    with zipfile.ZipFile(xapk) as archive:
        for name in archive.namelist():
            if not name.endswith(".apk"):
                continue
            original = Path(archive.extract(name, output / "original"))
            unsigned = output / f"{name}.unsigned"
            if name == BASE_APK:
                patch(original, unsigned, server_url)
            else:
                original.rename(unsigned)
            # Every split must carry the same signature or Android refuses the install
            sign(unsigned, output / name, keystore, build_tools)
            print(output / name)


if __name__ == "__main__":
    main(Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3]))

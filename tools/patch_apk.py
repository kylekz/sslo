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
GAME_DATA = "assets/bin/Data/"
# Original address -> path on the replacement server, and how often the 3.12.4 build uses it
ADDRESSES = {
    b"https://s3.ap-northeast-2.amazonaws.com/superstar-loona/version/": (b"/version/", 1),
    b"https://d3exy8s96shf22.cloudfront.net/": (b"/cdn/", 5),
    b"http://d3exy8s96shf22.cloudfront.net/": (b"/cdn/", 12),
}
KEYSTORE_PASSWORD = "android"


def replacement(original: bytes, server_url: str, path: bytes) -> bytes:
    """Unity stores string lengths, so the new address is padded to the old one's length."""
    url = server_url.rstrip("/").encode() + path
    padding = len(original) - len(url)
    if padding < 0:
        sys.exit(f"server URL is {-padding} characters too long")
    return url[:-1] + b"_" * padding + b"/"


def patch(source: Path, target: Path, server_url: str) -> None:
    seen = dict.fromkeys(ADDRESSES, 0)
    with zipfile.ZipFile(source) as old, zipfile.ZipFile(target, "w") as new:
        for entry in old.infolist():
            if entry.filename.startswith("META-INF/") and entry.filename.endswith((".SF", ".RSA", ".MF")):
                continue
            data = old.read(entry)
            if entry.filename.startswith(GAME_DATA):
                for original, (path, _) in ADDRESSES.items():
                    seen[original] += data.count(original)
                    data = data.replace(original, replacement(original, server_url, path))
            new.writestr(entry, data, compress_type=entry.compress_type)
    if seen != {original: count for original, (_, count) in ADDRESSES.items()}:
        sys.exit(f"unexpected addresses in the game, is this version 3.12.4? {seen}")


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

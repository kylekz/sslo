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
# Original address -> path on the replacement server
SERVED = {
    b"https://s3.ap-northeast-2.amazonaws.com/superstar-loona/version/": b"/version/",
    b"https://d3exy8s96shf22.cloudfront.net/": b"/cdn/",
    b"http://d3exy8s96shf22.cloudfront.net/": b"/cdn/",
    b"https://sslo-login.dalcomsoft.net/": b"/queue/",
}
# Dalcomsoft's live services. The revived game must never contact them.
BLOCKED = [
    b"https://fb.dalcomsoft.net/",
    b"https://failedsong.dalcomsoft.net/",
    b"https://oauth.dalcomsoft.net/",
    b"https://oauth-dev.dalcomsoft.net/",
]
KEYSTORE_PASSWORD = "android"


def pad(original: bytes, start: bytes, end: bytes) -> bytes:
    """Unity stores string lengths, so every new address must be exactly as long as the old one."""
    padding = len(original) - len(start) - len(end)
    if padding < 0:
        sys.exit(f"{start.decode()} is {-padding} characters too long")
    return start + b"_" * padding + end


def replacements(server_url: str) -> dict[bytes, bytes]:
    server = server_url.rstrip("/").encode()
    served = {original: pad(original, server + path[:-1], b"/") for original, path in SERVED.items()}
    # The .invalid domain is reserved, so these can never resolve
    return served | {original: pad(original, b"https://", b".invalid/") for original in BLOCKED}


def patch(source: Path, target: Path, server_url: str) -> None:
    addresses = replacements(server_url)
    unseen = set(addresses)
    with zipfile.ZipFile(source) as old, zipfile.ZipFile(target, "w") as new:
        for entry in old.infolist():
            if entry.filename.startswith("META-INF/") and entry.filename.endswith((".SF", ".RSA", ".MF")):
                continue
            data = old.read(entry)
            if entry.filename.startswith(GAME_DATA):
                for original, address in addresses.items():
                    if original in data:
                        unseen.discard(original)
                        data = data.replace(original, address)
            new.writestr(entry, data, compress_type=entry.compress_type)
    if unseen:
        sys.exit(f"addresses not found, is this version 3.12.4? {unseen}")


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

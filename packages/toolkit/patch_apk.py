"""Points the game at a replacement server and re-signs it.

Usage: patch_apk.py <server-url>
Reads the original XAPK from content/ and writes patched/ in the folder GAME_FILES, or in work/ if that is not set.
Source env.sh first, it needs the Java and Android tools.
"""

import os
import subprocess
import sys
import time
import zipfile
from collections.abc import Callable
from pathlib import Path

import quiet

BASE_APK = "com.dalcomsoft.sslo.apk"
GAME_DATA = "assets/bin/Data/"
BOOT_CONFIG = GAME_DATA + "boot.config"
STREAMING_ASSETS = "assets/ss/"
BUILD_DATE = b"buildDate=638451425768180790"
# Original address -> path on the replacement server
SERVED = {
    b"https://s3.ap-northeast-2.amazonaws.com/superstar-loona/version/": b"/version/",
    b"https://d3exy8s96shf22.cloudfront.net/": b"/cdn/",
    b"http://d3exy8s96shf22.cloudfront.net/": b"/cdn/",
    b"https://sslo-login.dalcomsoft.net/": b"/queue/",
    b"https://oauth.dalcomsoft.net/v1/": b"/id/",
    # Terms, privacy policy and a sign-up form
    b"https://account.dalcomsoft.com/": b"/p/",
    b"https://{0}account.dalcomsoft.com/": b"/p/",
}
# Dalcomsoft's live services. The revived game must never contact them.
BLOCKED = [
    b"https://fb.dalcomsoft.net/",
    b"https://failedsong.dalcomsoft.net/",
    b"https://oauth-dev.dalcomsoft.net/",
    # Emblems of their other games, which the first start would load for its loading animation
    b"http://d13i7sjdvvio90.cloudfront.net/",
]
# Nothing uses this any more, see quiet.py
SUPPORT = b"support.superstar.loona@dalcomsoft.com"
ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / os.environ.get("GAME_FILES", "work") / "patched"
# The same for every server, because Android does not replace a game with one that has another signature
KEYSTORE = ROOT / "work/patched/debug.keystore"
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
    blocked = {original: pad(original, b"https://", b".invalid/") for original in BLOCKED}
    support = {SUPPORT: pad(SUPPORT, b"nobody@", b".invalid")}
    return served | blocked | support | quiet.UNITY_SETTINGS


def renew_build_date(boot_config: bytes) -> bytes:
    """
    Android copies the game's text data to storage on first launch, and only does it again when this date changes.
    With the original date, an updated game keeps using old addresses, including Dalcomsoft's live servers.
    """
    if boot_config.count(BUILD_DATE) != 1:
        sys.exit("build date not found, is this version 3.12.4?")
    return boot_config.replace(BUILD_DATE, b"buildDate=%d" % time.time_ns())


def change(name: str, data: bytes) -> bytes | None:
    if name.startswith("META-INF/") and name.endswith((".SF", ".RSA", ".MF")):
        return None
    if name == "AndroidManifest.xml":
        return quiet.change_manifest(data)
    if name == "lib/arm64-v8a/libil2cpp.so":
        return quiet.change_code(data, quiet.ANDROID_CODE)
    return renew_build_date(data) if name == BOOT_CONFIG else data


def patch(
    source: Path,
    target: Path,
    change: Callable[[str, bytes], bytes | None],
    folders: str | tuple[str, ...] = (),
    addresses: dict[bytes, bytes] | None = None,
) -> None:
    """Copies a package. change can edit each file, or leave it out by returning None. addresses are replaced in folders."""
    addresses = addresses or {}
    unseen = set(addresses)
    with zipfile.ZipFile(source) as old, zipfile.ZipFile(target, "w") as new:
        for entry in old.infolist():
            data = change(entry.filename, old.read(entry))
            if data is None:
                continue
            if entry.filename.startswith(folders):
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


def main(server_url: str) -> None:
    xapk = next((ROOT / "content").glob("*LOONA*.xapk"))
    build_tools = max((Path(os.environ["ANDROID_HOME"]) / "build-tools").iterdir())
    OUTPUT.mkdir(parents=True, exist_ok=True)
    if not KEYSTORE.exists():
        KEYSTORE.parent.mkdir(parents=True, exist_ok=True)
        create_keystore(KEYSTORE)
    with zipfile.ZipFile(xapk) as archive:
        for name in archive.namelist():
            if not name.endswith(".apk"):
                continue
            original = Path(archive.extract(name, OUTPUT / "original"))
            unsigned = OUTPUT / f"{name}.unsigned"
            if name == BASE_APK:
                patch(original, unsigned, change, (GAME_DATA, STREAMING_ASSETS), replacements(server_url))
            else:
                patch(original, unsigned, change)
            # Every split must carry the same signature or Android refuses the install
            sign(unsigned, OUTPUT / name, KEYSTORE, build_tools)
            print((OUTPUT / name).relative_to(ROOT))


if __name__ == "__main__":
    main(sys.argv[1])

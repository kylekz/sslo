"""Points the iPhone game at a replacement server.

Usage: patch_ipa.py <server-url>
Reads the decrypted IPA from content/ and writes work/patched. The result has to be signed before an iPhone accepts it.
"""

import plistlib
import sys
import zipfile

from iphone import scenes
from patch_apk import OUTPUT, ROOT, patch

APP = "Payload/SuperStarLOONA.app/"
SETTINGS = {
    # Google's public test ID. The game's own ID brings up an ad consent form that blocks the title screen.
    "GADApplicationIdentifier": "ca-app-pub-3940256099942544~1458002511",
    "FacebookAutoLogAppEventsEnabled": False,
    "FacebookAdvertiserIDCollectionEnabled": False,
}


def change(name: str, data: bytes) -> bytes | None:
    # The App Store's own metadata says which country the game was bought in
    if "/_CodeSignature/" in name or name == "iTunesMetadata.plist":
        return None
    if name == f"{APP}Info.plist":
        return plistlib.dumps(plistlib.loads(data) | SETTINGS | scenes.SETTINGS)
    return scenes.adapt(data) if name == f"{APP}SuperStarLOONA" else data


def main(server_url: str) -> None:
    ipa = next((ROOT / "content").glob("*LOONA*.decrypted.ipa"))
    OUTPUT.mkdir(parents=True, exist_ok=True)
    patched = OUTPUT / "SuperStarLOONA.ipa"
    patch(ipa, patched, f"{APP}Data/", server_url, change)
    adapter = zipfile.ZipInfo(f"{APP}Frameworks/SceneAdapter.dylib")
    adapter.external_attr = 0o755 << 16
    with zipfile.ZipFile(patched, "a") as package:
        package.writestr(adapter, scenes.build_adapter(), compress_type=zipfile.ZIP_DEFLATED)
    print(patched.relative_to(ROOT))


if __name__ == "__main__":
    main(sys.argv[1])

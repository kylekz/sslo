"""Points the iPhone game at a replacement server.

Usage: patch_ipa.py <server-url>
Reads the decrypted IPA from content/ and writes patched/ in the folder GAME_FILES, or in work/ if that is not set.
The result has to be signed before an iPhone accepts it.
"""

import plistlib
import sys
import zipfile

import quiet
from iphone import scenes
from patch_apk import OUTPUT, ROOT, patch, replacements

APP = "Payload/SuperStarLOONA.app/"
CODE = f"{APP}Frameworks/UnityFramework.framework/UnityFramework"
SETTINGS = {
    # Google's public test ID. The game's own ID brings up an ad consent form that blocks the title screen.
    "GADApplicationIdentifier": "ca-app-pub-3940256099942544~1458002511",
    "FacebookAutoLogAppEventsEnabled": False,
    "FacebookAdvertiserIDCollectionEnabled": False,
    # Google's code looks for this before it does anything at launch. It is not in their documents
    "GADDelayInitialization": True,
}


def change(name: str, data: bytes) -> bytes | None:
    # The App Store's own metadata says which country the game was bought in
    if "/_CodeSignature/" in name or name == "iTunesMetadata.plist":
        return None
    if name == f"{APP}Info.plist":
        return plistlib.dumps(plistlib.loads(data) | SETTINGS | scenes.SETTINGS)
    if name == CODE:
        return quiet.change_code(data, quiet.IPHONE_CODE)
    return scenes.adapt(data) if name == f"{APP}SuperStarLOONA" else data


def main(server_url: str) -> None:
    if "//10.0.2.2" in server_url:
        sys.exit("Only the Android emulator knows 10.0.2.2. Set PUBLIC_URL in .env to an address the iPhone can reach")
    ipa = next((ROOT / "content").glob("*LOONA*.decrypted.ipa"))
    OUTPUT.mkdir(parents=True, exist_ok=True)
    patched = OUTPUT / "SuperStarLOONA.ipa"
    patch(ipa, patched, change, f"{APP}Data/", replacements(server_url))
    adapter = zipfile.ZipInfo(f"{APP}Frameworks/SceneAdapter.dylib")
    adapter.external_attr = 0o755 << 16
    with zipfile.ZipFile(patched, "a") as package:
        package.writestr(adapter, scenes.build_adapter(), compress_type=zipfile.ZIP_DEFLATED)
    print(patched.relative_to(ROOT))


if __name__ == "__main__":
    main(sys.argv[1])

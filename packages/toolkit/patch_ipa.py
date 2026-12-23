"""Points the iPhone game at a replacement server.

Usage: patch_ipa.py <server-url>
Reads the decrypted IPA from content/ and writes work/patched. The result has to be signed before an iPhone accepts it.
"""

import sys

from patch_apk import OUTPUT, ROOT, patch

APP = "Payload/SuperStarLOONA.app/"
SETTINGS = {
    # Google's public test ID. The game's own ID brings up an ad consent form that blocks the title screen.
    "GADApplicationIdentifier": "ca-app-pub-3940256099942544~1458002511",
    "FacebookAutoLogAppEventsEnabled": False,
    "FacebookAdvertiserIDCollectionEnabled": False,
}


def main(server_url: str) -> None:
    ipa = next((ROOT / "content").glob("*LOONA*.decrypted.ipa"))
    OUTPUT.mkdir(parents=True, exist_ok=True)
    patched = OUTPUT / "SuperStarLOONA.ipa"
    patch(ipa, patched, f"{APP}Data/", server_url, (f"{APP}Info.plist", SETTINGS))
    print(patched.relative_to(ROOT))


if __name__ == "__main__":
    main(sys.argv[1])

# SuperStar LOONA 3.12.4: findings

An overview of how the original game works. Details are from the Android version unless noted. The patched game runs in an Android 13 emulator, and everything below held up there unless noted.

## Package

- `com.dalcomsoft.sslo`, version code 23, built 2024-03-04, arm64 only, Android 7.0 or later.
- Unity 2020.3.25f1 with IL2CPP. The metadata (v27) is not encrypted, so class, method and field names are all readable.
- The game runs re-signed and in an emulator. No root, signature or anti-cheat checks have shown up.
- The network config allows plain HTTP, so a local server does not need TLS.

## iPhone version

- Same game version, Unity metadata version and encryption key. About 99% of the class, method and field names match, so the other documents should apply to it too.
- The original needs iOS 12 or later. The patched build needs iOS 13, which introduced scenes, and has only been tried on iOS 27. Both allow plain HTTP.
- It has the same server addresses, but in different files: `Data/resources.assets` instead of separate files, and `global-metadata.dat`. Patching them is enough, and the game's own code is unchanged.
- `patch_ipa.py` also changes two kinds of settings in `Info.plist`. Google's ad SDK otherwise shows a consent form over the title screen, and Facebook's SDK reports app events. Tapjoy's SDK is not blocked.
- Seen working on an iPhone with iOS 27: the tutorial, guest sign-up, login, the lobby, and playing songs with their results saved. Username accounts have not been tried there.

### Filling the iPhone Duo's screen

The game was built with the iOS 17.2 SDK, so iOS 27 treats it as an old app and leaves a black strip on the outer screen. `patch_ipa.py` fixes this in two parts, both in `packages/toolkit/iphone`:

- `scenes.py` raises the SDK version in the executable to 27.1. With 27.0 the strip stays.
- iOS closes apps with a 27 SDK that do not use scenes, and this version of Unity predates them. `SceneAdapter.m` is loaded into the game to add them. Unity stops with "No foreground window scene found at startup" if it starts before its scene is active, so the adapter delays it.

The adapter also hides side margins that differ from each other. The Duo's camera only adds one on its own side, which pushed dialogs off the other edge. The camera can now cover a little of the interface.

Unity also sizes its window to `UIScreen.mainScreen` whenever the game locks or unlocks rotation, such as when a song starts. On an open iPhone Duo that is still the size of the outer screen, so the adapter corrects the window afterwards.

Seen working on both screens, in both landscape directions, when closing the phone or switching apps during a paused song, and when opening the phone in the lobby.

## Startup

1. The client fetches a JSON manifest from `<manifestHead><serverCode>/manifest/<version>.txt?t=<ms>`.
   - `manifestHead` is a string in the `KeyVaultData` asset (`assets/bin/Data/b2b985fc229831f4183e8e523e2879de`).
   - It points at an S3 bucket that now returns 403. This string is what we patch.
2. The manifest supplies `ServerUrl`, `Cryption`, `ActiveVersion_Android`, `ActiveVersion_IOS`, `MusicRankServerUrl`, `TermsVersion`, `MaintenanceUrl` and others.
3. The client talks to `ServerUrl`, then downloads data tables and media from a CDN. The original CDN hostname no longer resolves.

### Updating a patched game

Android copies `global-metadata.dat`, which holds most of the game's text, to storage on first launch. It only does it again when `buildDate` in `boot.config` changes. A patched build that keeps the original date goes on using the old text, so newly redirected or blocked addresses have no effect and the game contacts Dalcomsoft's live servers. `patch_apk.py` gives every build a new date. iOS reads the file from the app itself.

## Game server protocol

- Every call is an HTTP `POST` to `ServerUrl` with a JSON body of `class`, `method` and `params`.
- Responses are JSON: `code`, `result`, and `invoke` (a list of server-pushed `method` and `params`). Success is code 1000.
- Headers: `X-SuperStar-AES-IV`, `X-SuperStar-API-Version` (8), `X-SuperStar-Class-Version`, `X-SuperStar-Asset-Version`, `X-SuperStar-Asset-Ignore`.
- Encryption is AES-256-CBC with PKCS7 padding, base64 encoded. The IV is the UTF-8 bytes of a random string.
- Requests are encrypted by default. Responses are only decrypted when the manifest sets `Cryption`, so our server can reply in plain JSON.
- `Account.createAuthentication` creates a guest account, so Google and Apple sign-in are not needed.
- See [api.md](api.md) for every call.

## Content

- Data tables are downloaded as encrypted JSON, using a different key from the protocol. See [asset-tables.md](asset-tables.md).
- `.seq` charts are fully decoded. `packages/toolkit/seq.py` reads and rewrites both bundled charts byte for byte.
- Bundled in the APK: menus, menu music, sound effects, fonts, title video, the tutorial song and its chart.
- Not bundled: every other song and chart, card art, themes, and all data tables.
- A fan-made build of 3.12.3 (`build11`) contains the missing content: 97 songs with charts for all three difficulties, 1,509 cards, the images and the tables. 756 files are still missing, mostly expired shop banners and unused card edges.
- The SSuRGents project has audio, covers and hard-mode charts for 96 songs in its own format.

## Not known yet

- Whether the Wayback Machine holds any of the missing files. It was offline when checked on 2026-12-24.

## Tools

- `packages/toolkit/seq.py <file.seq>` inspects a chart.
- `packages/toolkit/re/dis.sh <unpacked-dir> 'Class::method'` prints annotated disassembly. `class:Name` prints fields, and `--sig` prints signatures only.
  - The unpacked directory needs `base/` and `arm64/`, one for each APK inside the XAPK.
  - The table addresses in `dis.py` only apply to this exact build.

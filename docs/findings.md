# SuperStar LOONA 3.12.4: findings

An overview of how the original game works. [patches.md](patches.md) describes what we change in it. Details are from the Android version unless noted. The patched game runs in an Android 13 emulator, and everything below held up there unless noted.

## Package

- `com.dalcomsoft.sslo`, version code 23, built 2024-03-04, arm64 only, Android 7.0 or later.
- Unity 2020.3.25f1 with IL2CPP. The metadata (v27) is not encrypted, so class, method and field names are all readable.
- The game runs re-signed and in an emulator. No root, signature or anti-cheat checks have shown up.
- The network config allows plain HTTP, so a local server does not need TLS.

## iPhone version

- Same game version, Unity metadata version and encryption key. About 99% of the class, method and field names match, so the other documents should apply to it too.
- The original needs iOS 12 or later. The patched build needs iOS 13, which introduced scenes, and has only been tried on iOS 27. Both allow plain HTTP.
- It has the same server addresses, but in different files: `Data/resources.assets` instead of separate files, `global-metadata.dat`, and the list of emblems below `Data/Raw`.
- Seen working on an iPhone with iOS 27: the tutorial, guest sign-up, login, the lobby, and playing songs with their results saved. Username accounts have not been tried there.

## Startup

1. The client fetches a JSON manifest from `<manifestHead><serverCode>/manifest/<version>.txt?t=<ms>`.
   - `manifestHead` is a string in the `KeyVaultData` asset (`assets/bin/Data/b2b985fc229831f4183e8e523e2879de`).
   - It points at an S3 bucket that now returns 403. We [replace](patches.md#addresses) this string.
2. The manifest supplies `ServerUrl`, `Cryption`, `ActiveVersion_Android`, `ActiveVersion_IOS`, `MusicRankServerUrl`, `TermsVersion`, `MaintenanceUrl` and others.
3. The client talks to `ServerUrl`, then downloads data tables and media from a CDN. The original CDN hostname no longer resolves.

## Game server protocol

- Every call is an HTTP `POST` to `ServerUrl` with a JSON body of `class`, `method` and `params`.
- Responses are JSON: `code`, `result`, and `invoke` (a list of server-pushed `method` and `params`). Success is code 1000.
- Headers: `X-SuperStar-AES-IV`, `X-SuperStar-API-Version` (8), `X-SuperStar-Class-Version`, `X-SuperStar-Asset-Version`, `X-SuperStar-Asset-Ignore`.
- Encryption is AES-256-CBC with PKCS7 padding, base64 encoded. The IV is the UTF-8 bytes of a random string.
- Requests are encrypted by default. Responses are only decrypted when the manifest sets `Cryption`, so our server can reply in plain JSON.
- `Account.createAuthentication` creates a guest account, so Google and Apple sign-in are not needed.
- See [api.md](api.md) for every call.

## Content

- Data tables are downloaded as encrypted JSON, with the same key as the protocol. See [asset-tables.md](asset-tables.md).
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
  - It works on both versions: `<unpacked-dir>` is `work/app`, or the unpacked `SuperStarLOONA.app`.

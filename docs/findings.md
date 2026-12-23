# SuperStar LOONA 3.12.4 (Android): findings

Everything here comes from reading the package. Nothing has been run yet.

## Package

- `com.dalcomsoft.sslo`, version code 23, built 2024-03-04, arm64 only, Android 7.0 or later.
- Unity 2020.3.25f1 with IL2CPP. The metadata (v27) is not encrypted, so class, method and field names are all readable.
- No root, signature or anti-cheat classes were found in the game code. This is not proof that no check exists.
- The network config allows plain HTTP, so a local server does not need TLS.

## Startup

1. The client fetches a JSON manifest from `<manifestHead><serverCode>/manifest/<version>.txt?t=<ms>`.
   - `manifestHead` is a string in the `KeyVaultData` asset (`assets/bin/Data/b2b985fc229831f4183e8e523e2879de`).
   - It points at an S3 bucket that now returns 403. This string is what we patch.
2. The manifest supplies `ServerUrl`, `Cryption`, `ActiveVersion_Android`, `ActiveVersion_IOS`, `MusicRankServerUrl`, `TermsVersion`, `MaintenanceUrl` and others.
3. The client talks to `ServerUrl`, then downloads data tables and media from a CDN. The original CDN hostname no longer resolves.

## Game server protocol

- Every call is an HTTP `POST` to `ServerUrl` with a JSON body of `clazz`, `method` and `paramz`.
- Responses are JSON: `code`, `result`, and `invoke` (a list of server-pushed `method` and `paramz`).
- Headers: `X-SuperStar-AES-IV`, `X-SuperStar-API-Version` (8), `X-SuperStar-Class-Version`, `X-SuperStar-Asset-Version`, `X-SuperStar-Asset-Ignore`.
- Encryption is AES-256-CBC with PKCS7 padding, base64 encoded. The IV is the UTF-8 bytes of a random string.
- Requests are encrypted by default. Responses are only decrypted when the manifest sets `Cryption`, so our server can reply in plain JSON.
- `Account.createAuthentication` creates a guest account, so Google and Apple sign-in should not be needed.
- See [api.md](api.md) for every call.

## Content

- Data tables look like CSV with three header rows: column name, type, and scope. The bundled `tutorial_*_builtin` tables are complete examples.
- `.seq` charts are fully decoded. `tools/seq.py` reads and rewrites both bundled charts byte for byte.
- Bundled in the APK: menus, menu music, sound effects, fonts, title video, the tutorial song and its chart.
- Not bundled: every other song and chart, card art, themes, and all data tables.
- The SSuRGents project has audio, covers and hard-mode charts for 96 songs. These need converting to `.seq`.

## Not known yet

- Whether the app starts in an emulator, or after being re-signed.
- The exact JSON each response needs. Field names are known, but not which ones are required.
- How channels in a `.seq` map to lanes and note types.
- Whether the iOS build matches this one.
- Whether the Wayback Machine holds any of the CDN. It was offline when checked on 2026-12-24.

## Tools

- `tools/seq.py <file.seq>` inspects a chart.
- `tools/re/dis.sh <unpacked-dir> 'Class::method'` prints annotated disassembly. `class:Name` prints fields, and `--sig` prints signatures only.
  - The unpacked directory needs `base/` and `arm64/`, one for each APK inside the XAPK.
  - The table addresses in `dis.py` only apply to this exact build.

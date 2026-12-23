# SuperStar LOONA revival

A replacement server for SuperStar LOONA 3.12.4, plus the tools to point the original game at it.

A new player can install the patched game, play the tutorial, sign up with a username and password or play as a guest, reach the lobby, download any of the 97 songs, play it and have the result saved.

## Layout

| Path | What it is |
|---|---|
| `apps/server` | The game server: TypeScript on Bun, with SQLite for player data |
| `packages/toolkit` | Python scripts that unpack, patch and analyse the game |
| `docs` | How the original game works, from reverse engineering it |
| `content` | The original game files. Not in git |
| `work` | Everything generated from them. Not in git |

## Setup

You need Bun, Python 3, a JDK, Xcode's command line tools, and an Android SDK with `platform-tools`, `emulator`, `build-tools` and an arm64 system image that includes Google APIs. `packages/toolkit/env.sh` holds the paths.

1. Put these in `content/`:
   - The original game, `SUPERSTAR+LOONA_3.12.4.xapk`.
   - The game's downloads: its songs, images and data tables.
2. Build everything:

   ```bash
   bun install
   bun run unpack
   bun run assets
   bun run patch
   ```

3. Start the server:

   ```bash
   bun run dev
   ```

4. Create an emulator called `sslo` once, then start it, and install and open the game:

   ```bash
   avdmanager create avd -n sslo -k "system-images;android-33;google_apis;arm64-v8a" -d pixel_6
   packages/toolkit/phone.sh boot
   packages/toolkit/phone.sh install
   packages/toolkit/phone.sh start
   ```

The game reaches the server at `http://10.0.2.2:8080`, which is the host machine as seen from the Android emulator. To use another address, set `PUBLIC_URL` for `assets`, `patch` and `dev` alike. It must be 27 characters or shorter, because it replaces text of a fixed length inside the game.

The server only accepts connections from this computer. Set `HOST` to listen on another network address.

Restart the server after running `assets`.

## Documentation

- [findings.md](docs/findings.md): overview of the package, protocol and encryption
- [boot-flow.md](docs/boot-flow.md): every request from launch to the lobby
- [accounts.md](docs/accounts.md): guest accounts, usernames and passwords, and sessions
- [song-loop.md](docs/song-loop.md): song select, cards, playing and results
- [asset-tables.md](docs/asset-tables.md): the data tables and the CDN
- [charts.md](docs/charts.md): the `.seq` chart format
- [api.md](docs/api.md): every call the client can make

## What is missing

- Shop, card packs, upgrades, missions, league, arena, mail and events. The server sends empty replies for the ones the game asks about.
- High scores and stars are stored but not sent back at login, so they disappear from song select after a restart.
- Balances never change, and rewards are not granted.
- Sign-in is a proof of concept. Passwords travel unencrypted and email addresses are not checked, so do not expose the server to the internet. See [accounts.md](docs/accounts.md).

The music, artwork and code of the game belong to their owners. This repository contains none of them.

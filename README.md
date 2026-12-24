# SuperStar LOONA revival

A replacement server for SuperStar LOONA 3.12.4, plus the tools to point the original game at it.

It works with the Android and iPhone versions. A new player can install the patched game, play the tutorial, sign up with a username and password or play as a guest, and play any of the 97 songs. Scores, currency, cards, card packs, upgrades, the shop, missions, attendance rewards and the weekly league all work and are saved. The admin panel adds new songs, cards and albums, and puts limited cards on sale.

## Layout

| Path                                   | What it is                                                                   |
| -------------------------------------- | ---------------------------------------------------------------------------- |
| `apps/server`                          | The game server: TypeScript on Bun with Effect, and Postgres for player data |
| `apps/admin`                           | The admin panel, built with TanStack Start                                   |
| `packages/database`                    | The database schema and its migrations                                       |
| `packages/auth`                        | Sign-in checks for the game and the admin panel                              |
| `packages/content`                     | What the admin panel can decide: themes, groups, prices and song rewards     |
| `packages/lint`, `packages/typescript` | Settings every package shares                                                |
| `packages/beatmaps`                    | Reads, writes, checks and generates beatmaps                                 |
| `packages/toolkit`                     | Scripts that unpack, patch and analyse the game, and make new songs          |
| `custom`                               | Pictures we made for new cards, ready to upload in the admin panel           |
| `docs`                                 | How the original game works, from reverse engineering it                     |
| `content`                              | The original game files. Not in git                                          |
| `work`                                 | Everything generated from them. Not in git                                   |

## Setup

You need Bun 1.5 or later, Docker, Python 3, a JDK, Xcode's command line tools, and an Android SDK with `platform-tools`, `emulator`, `build-tools` and an arm64 system image that includes Google APIs. `packages/toolkit/env.sh` holds the paths. Making new content also takes Google Chrome, and `ffmpeg` and `libsndfile` from Homebrew.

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

3. Start everything, the same way as in production. The settings are in `.env`, which `unpack` wrote:

   ```bash
   docker compose up -d --build
   ```

   The admin panel is at <http://localhost:3100>, and emails with sign-up codes arrive at <http://localhost:8035>.

   To work on the code, use `bun run dev` instead. It stops the containers of the server and the panel, and runs both from the source, so changes take effect at once. `docker compose up -d` brings the containers back.

4. Create an emulator called `sslo` once, then start it, and install and open the game:

   ```bash
   avdmanager create avd -n sslo -k "system-images;android-33;google_apis;arm64-v8a" -d pixel_6
   packages/toolkit/phone.sh boot
   packages/toolkit/phone.sh install
   packages/toolkit/phone.sh start
   ```

The game reaches the server at `http://10.0.2.2:8080`, which is the host machine as seen from the Android emulator. To use another address, set `PUBLIC_URL` in `.env`, then run `assets` and `patch` again. It must be 27 characters or shorter, because it replaces text of a fixed length inside the game.

Only this computer can connect. Set `HOST` in `.env` to listen on another network address.

After running `assets`, restart the server: `docker compose restart server admin`.

[emulator.md](docs/emulator.md) shows how to get around in the game, and how to try something with a database of its own.

## iPhone

This needs a Mac with Apple silicon and Xcode, an Apple account that has owned the game, and an iPhone that can reach the server. [Tailscale](https://tailscale.com) works well for that.

1. Get the game from your own purchases. [ipatool](https://github.com/majd/ipatool) downloads it from your own purchases with `ipatool download -i 1639298401`, even though it is no longer in the App Store. The build needs a decrypted copy without your Apple account details, which the download contains.
2. Save it as `content/SuperStarLOONA_3.12.4.decrypted.ipa`.
3. In Xcode, add your Apple account under **Settings > Accounts**, then create an **Apple Development** certificate under **Manage Certificates**. `security find-identity -v -p codesigning` should list it. If it does not, install the WWDR G3 certificate from [Apple](https://www.apple.com/certificateauthority/).
4. Connect the iPhone and turn on **Settings > Privacy & Security > Developer Mode** on it.
5. Set `HOST=100.x.y.z` and `PUBLIC_URL=http://100.x.y.z:8080` in `.env`, with the address the iPhone will use. Then build everything and start the server on it:

   ```bash
   bun run assets
   bun run patch:ios
   docker compose up -d --build
   ```

6. Install the game:

   ```bash
   packages/toolkit/iphone.sh install
   ```

   Choose **Always Allow** when macOS asks for access to the signing key.

7. The first time, trust the certificate on the iPhone under **Settings > General > VPN & Device Management**.

With a free Apple account the game stops opening after 7 days. Run `iphone.sh install` again to renew it.

`assets` writes the address into every data table, so run it again when switching between the emulator and an iPhone.

`patch:ios` writes `work/patched/SuperStarLOONA.ipa`. It is complete but unsigned, so it can also be installed with another sideloading tool instead of `iphone.sh`. It only works with the server address it was built for. It contains the game itself, so do not publish it.

An ID can only be registered by one Apple account. If `org.sslorevival.game` is taken, set `IPHONE_BUNDLE_ID` to one of your own.

## Documentation

Start here to make or try something:

- [new-content.md](docs/new-content.md): adding an album with its cards, border, art and songs, step by step
- [emulator.md](docs/emulator.md): trying things in the game, with a server and a database of their own
- [card-borders.md](docs/card-borders.md): drawing a border for cards
- [songs.md](docs/songs.md): how songs and beatmaps are made up, and the ones we made

What we built:

- [server.md](docs/server.md): how our server works, and the values we chose
- [deployment.md](docs/deployment.md): running everything on a server of your own, with updates and backups
- [admin.md](docs/admin.md): the admin panel, who can sign in, and running it
- [patches.md](docs/patches.md): everything we change in the game itself, on Android and iPhone
- [api.md](docs/api.md): every call the client can make, and whether our server answers it
- [tooling.md](docs/tooling.md): linting, formatting and type checks

How the original game works:

- [findings.md](docs/findings.md): overview of the package, protocol and encryption
- [boot-flow.md](docs/boot-flow.md): every request from launch to the lobby
- [accounts.md](docs/accounts.md): guest accounts, usernames and passwords, and sessions
- [account-linking.md](docs/account-linking.md): turning a guest into a member and back, and deleting accounts
- [song-loop.md](docs/song-loop.md): song select, cards, playing and results
- [cards.md](docs/cards.md): packs, upgrades, selling and the card book
- [shop.md](docs/shop.md): currencies, the shop, the mailbox and the profile
- [missions.md](docs/missions.md): missions, attendance, the weekly league and records
- [asset-tables.md](docs/asset-tables.md): the data tables and the CDN
- [charts.md](docs/charts.md): the `.seq` chart format

## What is missing

- Anything that cost real money. The server refuses to start such a purchase.
- Events, passes, the superstar league, ads and gifts to friends. See [server.md](docs/server.md#not-included).
- The new server has not been tried with an iPhone yet.

The patched game has no ads or trackers any more, and talks to nothing but our server and the store's billing service. [patches.md](docs/patches.md#ads-and-trackers) has the details. The iPhone version of that has not been tried yet.

Before opening the server to other people, read [deployment.md](docs/deployment.md) and the [known limits](docs/server.md#known-limits). Running the game for the public also needs permission from the owners of its music and artwork.

The music, artwork and code of the game belong to their owners. This repository contains none of them.

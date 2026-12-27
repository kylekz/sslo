# SuperStar LOONA revival

A replacement server for SuperStar LOONA 3.12.4, plus the tools to point the original game at it.

This is an unofficial fan project, and has nothing to do with Dalcomsoft or the companies of the artists. **It contains no files of the game**, so you need your own copy.

It works with the Android and iPhone versions. A new player can install the patched game, play the tutorial, sign up with a username and password or play as a guest, and play the 97 songs of the original and the ones we added. Scores, currency, cards, card packs, upgrades, the shop, missions, attendance rewards and the weekly league all work and are saved. The admin panel adds new songs, cards and albums, and puts limited cards on sale.

## Layout

| Path                                   | What it is                                                                                        |
| -------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `apps/server`                          | The game server: TypeScript on Bun with Effect, and Postgres for player data                      |
| `apps/admin`                           | The admin panel, built with TanStack Start                                                        |
| `packages/database`                    | The database schema and its migrations                                                            |
| `apps/cli`                             | The `sslo` command: its subcommands, options and help                                             |
| `packages/auth`                        | Sign-in checks for the game and the admin panel                                                   |
| `packages/content`                     | What the admin panel can decide: themes, groups, prices and song rewards                          |
| `packages/lint`, `packages/typescript` | Settings every package shares                                                                     |
| `packages/beatmaps`                    | Reads, writes, checks and generates beatmaps                                                      |
| `packages/toolkit`                     | The code behind most `sslo` commands: unpacks, patches and looks up the game, and makes new songs |
| `custom`                               | What we added to the game: its description, pictures and beatmaps                                 |
| `docs`                                 | How the original game works, from reverse engineering it                                          |
| `content`                              | The original game files. Not in git                                                               |
| `work`                                 | Everything generated from them. Not in git                                                        |

## Setup

You need Bun 1.5 or later, Docker, and for the Android game a JDK and an Android SDK with `platform-tools`, `emulator`, `build-tools` and an arm64 system image that includes Google APIs. They are found where Homebrew and Android Studio put them, or in `JAVA_HOME` and `ANDROID_HOME`. The iPhone game needs a Mac with Xcode. Making new content also takes Google Chrome, and `ffmpeg` and `libsndfile` from Homebrew.

1. **Put the original game into `content/`.** The files can have any name, because the setup looks inside:

   | What                          | Needed for           | Where to get it                                                                           |
   | ----------------------------- | -------------------- | ----------------------------------------------------------------------------------------- |
   | The Android game, 3.12.4      | Everything           | An `.apk`, `.apks`, `.apkm` or `.xapk` for arm64-v8a                                      |
   | `dump/`, the game's downloads | Everything           | Tables, pictures and songs, as [asset-tables.md](docs/asset-tables.md#the-dump) describes |
   | The iPhone game, 3.12.4       | Playing on an iPhone | A decrypted `.ipa`, [see below](#iphone)                                                  |

   They belong to their owners. Git ignores the folder, so do not add them by force.

2. **Install and build:**

   ```bash
   bun install                # also makes the `sslo` command available
   sslo setup                 # unpacks the game, writes .env and builds the tables
   sslo build android         # the game, for the emulator
   ```

   If your terminal does not find `sslo`, use `bun sslo`. `sslo --help` lists everything it can do.

   `sslo` always runs the folder it was first installed from. In another copy of the project, such as a git worktree, `bun sslo` runs that copy instead. To move the command there for good, run `bun link` in its `apps/cli`.

3. **Start it**, the same way as in production:

   ```bash
   sslo up --seed retail      # or custom
   ```

   `--seed` chooses once what a new database starts with: `retail` is the original game, and `custom` has everything we added as well. That needs our pictures and music in `content/seed`, which are not in git. [server.md](docs/server.md#the-seeds) explains both. Later, `sslo up` is enough.

   The admin panel is at <http://localhost:3100>, and emails with sign-up codes arrive at <http://localhost:8035>.

   To work on the code, use `bun run dev` instead. It stops the containers of the server and the panel, and runs both from the source, so changes take effect at once. `sslo up` brings the containers back.

4. **Play.** Create an emulator called `sslo` once, then start it, and install and open the game:

   ```bash
   avdmanager create avd -n sslo -k "system-images;android-33;google_apis;arm64-v8a" -d pixel_6
   sslo emulator boot
   sslo emulator install
   sslo emulator start
   ```

The game reaches the server at `http://10.0.2.2:8080`, which is the host machine as seen from the Android emulator. The address is `PUBLIC_URL` in `.env`, and part of the game and its tables. After changing it, run `sslo build tables android` and `sslo up`. It must be 27 characters or shorter, because it replaces text of a fixed length inside the game.

`sslo build android --skip-tutorial` makes a game that never asks whether to play the tutorial, and `SKIP_TUTORIAL=true` in `.env` does the same for every build.

Only this computer can connect. [A server of your own](docs/deployment.md) is for playing on real phones, also next to the one for development on the same computer.

[emulator.md](docs/emulator.md) shows how to get around in the game, and how to try something with a database of its own. The iPhone game runs [in the simulator](docs/mod.md#the-simulator) of a Mac.

## iPhone

This needs a Mac with Apple silicon and Xcode, an Apple account that has owned the game, and an iPhone that can reach the server. [Tailscale](https://tailscale.com) works well for that.

1. Download your own purchase of the game, for example with [ipatool](https://github.com/majd/ipatool): `ipatool download -i 1639298401`. This works even though the game is no longer in the App Store. The build needs a decrypted copy. Take your Apple account details out of it, because the download contains them.
2. Put it into `content/`. Any name will do.
3. In Xcode, add your Apple account under **Settings > Accounts**, then create an **Apple Development** certificate under **Manage Certificates**. `security find-identity -v -p codesigning` should list it. If it does not, install the WWDR G3 certificate from [Apple](https://www.apple.com/certificateauthority/).
4. Connect the iPhone and turn on **Settings > Privacy & Security > Developer Mode** on it.
5. Set up [a server the iPhone can reach](docs/deployment.md#next-to-development-on-the-same-computer), with its settings in `.env.prod`. Then build the game for it and install it:

   ```bash
   sslo --prod build iphone
   sslo --prod iphone install
   ```

   Choose **Always Allow** when macOS asks for access to the signing key.

6. The first time, trust the certificate on the iPhone under **Settings > General > VPN & Device Management**.

Later installs also work over Wi-Fi, if the iPhone is near and on the same network.

With a free Apple account the game stops opening after 7 days. Run `sslo --prod iphone install` again to renew it.

`build iphone` writes `patched/SuperStarLOONA.ipa` into the folder for that server. It is complete but unsigned, so it can also be installed with another sideloading tool. It contains the game itself, so do not publish it.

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
- [mod.md](docs/mod.md): our own code in the game, for windows and buttons it never had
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
- [missions.md](docs/missions.md): missions, attendance, calendars, the weekly league, records and events
- [star-passes.md](docs/star-passes.md): star passes, their levels and the premium pass for diamonds
- [news.md](docs/news.md): the banners in the lobby and where they lead
- [asset-tables.md](docs/asset-tables.md): the data tables and the CDN
- [charts.md](docs/charts.md): the `.seq` chart format

## What is missing

- Anything that cost real money. The server refuses to start such a purchase.
- The superstar league, ads and gifts to friends. See [server.md](docs/server.md#not-included).

The patched game has no ads or trackers any more, and talks to nothing but our server and the store's billing service. [patches.md](docs/patches.md#ads-and-trackers) has the details. On Android, its network traffic was watched to be sure. On the iPhone, only the question about tracking was seen to be gone.

Before opening the server to other people, read [deployment.md](docs/deployment.md) and the [known limits](docs/server.md#known-limits). Running the game for the public also needs permission from the owners of its music and artwork.

## Licence

Our code is under the [MIT License](LICENSE). The components in `apps/admin/src/components/ui` come from shadcn/ui and have [their own copy of it](apps/admin/src/components/ui/LICENSE).

The licence does not cover the photos, album covers and logos in `custom`, which belong to their owners. So do the music, artwork and code of the game, and this repository contains none of them.

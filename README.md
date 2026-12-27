# SuperStar LOONA revival

A replacement server for SuperStar LOONA 3.12.4, plus the tools to point the original game at it.

This is an unofficial fan project, and has nothing to do with Dalcomsoft or the companies of the artists. **It contains no files of the game**, so you need your own copy.

It works with the Android and iPhone versions. A new player can install the patched game, play the tutorial, sign up with a username and password or play as a guest, and play the 92 songs of the original. Scores, currency, cards, card packs, upgrades, the shop, missions, attendance rewards, star passes and the weekly league all work and are saved.

- [What we added](#what-we-added), [what we changed](#what-we-changed) and [what is missing](#what-is-missing)
- [Setup](#setup), with the original game
- [Our albums, with your music](#our-albums-with-your-music)
- [iPhone](#iphone)
- [Documentation](#documentation)

## What we added

Mostly what the members of LOONA released since 2023, made the way the game's own staff would have:

- **93 songs on 29 albums,** each with beatmaps for easy, normal and hard:

  | Artist         | Songs | Albums and singles                                                                                                |
  | -------------- | ----- | ----------------------------------------------------------------------------------------------------------------- |
  | ARTMS          | 28    | The Carol 3.0, Birth, DALL, BURN, Club Icarus, Club Icarus Remix, Born Stunner, Hyper-Ego, Blue Blood (DEMO Ver.) |
  | ODD EYE CIRCLE | 7     | Version Up, Sweet Crazy Love (Eng Ver.)                                                                           |
  | Loossemble     | 18    | Loossemble, One of a Kind, TTYL                                                                                   |
  | Yves           | 25    | LOOP, I Did, Soft Error, NAIL, Cute & Anxiety                                                                     |
  | HeeJin         | 8     | K, Algorithm (Eng Ver.), Savior                                                                                   |
  | HaSeul         | 4     | Plastic Candy, Fragile Eyes, Love Poison, Afterglow                                                               |
  | Kim Lip        | 1     | Can You Entertain?                                                                                                |
  | JinSoul        | 1     | Ring of Chaos                                                                                                     |
  | Choerry        | 1     | Pressure                                                                                                          |

- **149 cards,** each also as a prism card. Every album has a border drawn for it.
- **Chuu** on the six albums of LOONA that the game left her out of.
- **10 limited themes,** with two star passes, three events with missions and three in which players collect things. They have dates until November 2027.
- **31 wallpapers** for the lobby, which the shop also sells in sets, and a set of profile pictures.
- **An [admin panel](docs/admin.md)** to make all of this without touching the code: songs with an editor for beatmaps, cards, borders, wallpapers, events, prices, news and gifts.
- **[Windows of our own](docs/mod.md)** inside the game. So far these are tools for testing, which give diamonds and cards.

[songs.md](docs/songs.md#the-songs-we-have) lists every song.

## What we changed

- **Accounts are on our server.** Players sign up with a username and password, and the buttons for Google, Facebook and Apple are hidden.
- **Nothing costs real money.** The server refuses to start such a purchase. Songs can give diamonds instead, and the premium star pass costs diamonds.
- **Old content can come back.** The panel puts the original limited themes on sale again, and runs the original events and star passes again.
- **No ads and trackers.** The patched game talks to nothing but our server and the store's billing service. On Android, its network traffic was watched to be sure. On the iPhone, only the question about tracking was seen to be gone.
- **Some values are ours,** such as the odds of card packs, because only the original server knew them.

The details are in [admin.md](docs/admin.md#what-we-changed-about-the-original-game) for content, [server.md](docs/server.md#values-we-chose) for values and [patches.md](docs/patches.md) for the game itself.

## What is missing

- The superstar league, ads and gifts to friends. See [server.md](docs/server.md#not-included).
- The [original offers](docs/shop.md#recommended-offers) for real money. Offers from the panel take their place.
- Whatever your copy of the game's downloads lacks. The game gets an empty picture or silence for it. [asset-tables.md](docs/asset-tables.md#what-is-missing) lists what ours lacks.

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

You need Bun 1.5 or later, Docker, and for the Android game a JDK and an Android SDK with `platform-tools`, `emulator`, `build-tools` and an arm64 system image that includes Google APIs. They are found where Homebrew and Android Studio put them, or in `JAVA_HOME` and `ANDROID_HOME`. The iPhone game needs a Mac with Xcode. Adding our albums or making new ones also takes Google Chrome, and `ffmpeg` and `libsndfile` from Homebrew.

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
   sslo up --seed retail
   ```

   This fills the new database with the original game. Later, `sslo up` is enough. What we added [comes afterwards](#our-albums-with-your-music), because it needs music that is not in the repository.

   The admin panel is at <http://localhost:3100>, and emails with sign-up codes arrive at <http://localhost:8035>.

   To work on the code, use `bun run dev` instead. It stops the containers of the server and the panel, and runs both from the source, so changes take effect at once. `sslo up` brings the containers back.

4. **Play.** Create an emulator called `sslo` once, then start it, and install and open the game:

   ```bash
   avdmanager create avd -n sslo -k "system-images;android-33;google_apis;arm64-v8a" -d pixel_6
   sslo emulator boot
   sslo emulator install
   sslo emulator start
   ```

5. **Let yourself into the admin panel.** Create an ID in the game, then run `sslo admin <ID>`. The panel takes the same ID and password.

The game reaches the server at `http://10.0.2.2:8080`, which is the host machine as seen from the Android emulator. The address is `PUBLIC_URL` in `.env`, and part of the game and its tables. After changing it, run `sslo build tables android` and `sslo up`. It must be 27 characters or shorter, because it replaces text of a fixed length inside the game.

`sslo build android --skip-tutorial` makes a game that never asks whether to play the tutorial, and `SKIP_TUTORIAL=true` in `.env` does the same for every build.

Only this computer can connect. [A server of your own](docs/deployment.md) is for playing on real phones, also next to the one for development on the same computer.

[emulator.md](docs/emulator.md) shows how to get around in the game, and how to try something with a database of its own. The iPhone game runs [in the simulator](docs/mod.md#the-simulator) of a Mac.

## Our albums, with your music

The beatmaps, photos and borders of our albums are in `custom`. **The music is not, so you need your own copies of the songs.** FLAC, MP3 and M4A all work. For each album you have, with Hyper-Ego by ARTMS as the example:

1. **Look up its songs** in `custom/artms_blue_blood/album.json`. `trackNumber` and `title` say which song it is, and `files` is its name here:

   ```json
   { "files": "artms_from_wings_to_soul", "title": "From Wings To Soul", "trackNumber": 1 }
   ```

   Track 2, Born Stunner, came out as a single before, so it is in `custom/artms_born_stunner` instead.

2. **Cut each song** to the part that the beatmaps are for. The full songs can be anywhere, and `content/music` is one place that git ignores:

   ```bash
   sslo song cut artms_from_wings_to_soul "content/music/Hyper-Ego/01 From Wings To Soul.flac"
   sslo song cut artms_blue_blood "content/music/Hyper-Ego/03 Blue Blood.flac"
   sslo song cut artms_icarus_gang "content/music/Hyper-Ego/04 Icarus Gang.flac"
   sslo song cut artms_hyper_crush "content/music/Hyper-Ego/05 Hyper Crush.flac"
   sslo song cut artms_pixel_memory "content/music/Hyper-Ego/06 Pixel Memory.flac"
   ```

3. **Check that the notes are on the beat:**

   ```bash
   sslo song fit artms_from_wings_to_soul artms_blue_blood artms_icarus_gang artms_hyper_crush artms_pixel_memory
   ```

   If it says that a song fits worse than the original ones, your copy is probably another version of it, or begins earlier or later than ours. Pixel Memory is an exception: its easy beatmap is a little below the others with the right copy too.

4. **Add the album** with its songs and cards. The game gets it when it is opened the next time:

   ```bash
   sslo album add artms_blue_blood --publish
   ```

   This needs somebody who can [sign in to the panel](docs/admin.md#who-can-sign-in), because it does the same as an admin would there. Several albums can go into one command, which has to have all of their songs.

<details>
<summary><b>The folder of each album</b></summary>

| Artist         | Album                       | Songs | Folder in `custom`         |
| -------------- | --------------------------- | ----- | -------------------------- |
| ARTMS          | The Carol 3.0               | 1     | `artms_the_carol_3_0`      |
| ARTMS          | Birth                       | 1     | `artms_birth`              |
| ARTMS          | DALL                        | 10    | `artms_va`                 |
| ARTMS          | BURN                        | 1     | `artms_burn`               |
| ARTMS          | Club Icarus                 | 5     | `artms_icarus`             |
| ARTMS          | Club Icarus Remix           | 3     | `artms_icarus_remix`       |
| ARTMS          | Born Stunner                | 1     | `artms_born_stunner`       |
| ARTMS          | Hyper-Ego                   | 5     | `artms_blue_blood`         |
| ARTMS          | Blue Blood (DEMO Ver.)      | 1     | `artms_blue_blood_demo`    |
| ODD EYE CIRCLE | Version Up                  | 6     | `oec_version_up`           |
| ODD EYE CIRCLE | Sweet Crazy Love (Eng Ver.) | 1     | `oec_sweet_crazy_love_eng` |
| Loossemble     | Loossemble                  | 6     | `loossemble_loossemble`    |
| Loossemble     | One of a Kind               | 6     | `loossemble_one_of_a_kind` |
| Loossemble     | TTYL                        | 6     | `loossemble_ttyl`          |
| Yves           | LOOP                        | 4     | `yves_loop`                |
| Yves           | I Did                       | 5     | `yves_i_did`               |
| Yves           | Soft Error                  | 6     | `yves_soft_error`          |
| Yves           | NAIL                        | 5     | `yves_nail`                |
| Yves           | Cute & Anxiety              | 5     | `yves_cute_anxiety`        |
| HeeJin         | K                           | 6     | `heejin_k`                 |
| HeeJin         | Algorithm (Eng Ver.)        | 1     | `heejin_algorithm_eng`     |
| HeeJin         | Savior                      | 1     | `heejin_savior`            |
| HaSeul         | Plastic Candy               | 1     | `haseul_plastic_candy`     |
| HaSeul         | Fragile Eyes                | 1     | `haseul_fragile_eyes`      |
| HaSeul         | Love Poison                 | 1     | `haseul_love_poison`       |
| HaSeul         | Afterglow                   | 1     | `haseul_afterglow`         |
| Kim Lip        | Can You Entertain?          | 1     | `kimlip_can_you_entertain` |
| JinSoul        | Ring of Chaos               | 1     | `jinsoul_ring_of_chaos`    |
| Choerry        | Pressure                    | 1     | `choerry_pressure`         |

</details>

**Then the rest,** which needs no music, only the albums it belongs to. If one is missing, the command names it:

```bash
sslo theme add loossemble_night_out              # a limited theme, for sale on its dates
sslo event add loossemble_night_out              # the event that belongs to it
sslo wallpaper add lobby_wallpapers --publish    # the wallpapers and the sets with them
```

[custom/README.md](custom/README.md) says what each folder is.

**Not everything gets in this way:**

- Chuu's cards on the albums of LOONA, new photos for yyxy, and the theme Magic the ARTMS with its star pass were made by hand in the panel. Their pictures are in `custom`.
- The star pass in `artms_city_glow` takes its prices and rewards from that one, so `sslo event add` refuses it without the other.
- If your copy of the game's downloads has songs by ARTMS already, they stay in the list next to ours. The page "Songs" can hide them.
- Songs give no diamonds until you set an amount on the page "Song rewards". We use 5 for each of 10 songs a day, and 10 for the first three stars.

`sslo up --seed custom` starts a new database with all of it at once. That only works with the exact pictures and music in `content/seed`, which are not in git. `sslo seed save` writes them from a database that has everything. [server.md](docs/server.md#the-seeds) explains both seeds.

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

## For other people

Before opening the server to other people, read [deployment.md](docs/deployment.md) and the [known limits](docs/server.md#known-limits). Running the game for the public also needs permission from the owners of its music and artwork.

## Licence

Our code is under the [MIT License](LICENSE). The components in `apps/admin/src/components/ui` come from shadcn/ui and have [their own copy of it](apps/admin/src/components/ui/LICENSE).

The licence does not cover the photos, album covers and logos in `custom`, which belong to their owners. So do the music, artwork and code of the game, and this repository contains none of them.

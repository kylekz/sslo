# Data tables and CDN files

How 3.12.4 gets its data tables and media, and how `sslo build tables` makes them out of a dump of the original ones.
Everything about the game was read from `libil2cpp.so` and checked against the real files, unless marked **seen live** or **unconfirmed**. What the admin panel adds to the tables is in [server.md](server.md#what-the-admin-panel-publishes).

## Table file format

`gzip( base64( AES-256-ECB, PKCS7 ( UTF-8 JSON ) ) )`

- The JSON is an array of row objects. Missing keys keep their default, unknown keys are ignored, names are case-insensitive.
- ECB has no IV. The key is a 32-character string in `CipherSimple.open`. It is the same one that the game encrypts its requests with, so the server makes tables too (`content/LiveTables.ts`). The build tool finds it in the game's metadata.
- `AssetURLData` is the exception: no gzip, and the JSON is one object of `{url: size in bytes}`. The client only uses it to show download sizes.
- Send `.json.gz` files as they are. A `Content-Encoding: gzip` header would make Unity unpack them a second time (**unconfirmed**).
- All 7 tables that the fan build has as the CDN sent them decode this way.

## How the client finds the tables

It calls `Platform.checkAssetBundle` with `[assetVersion]`. The `result` is:

```json
{
  "version": 260,
  "context": {
    "CdnAddress": { "file": "http://host/cdn/", "version": 1 },
    "MusicData": { "file": "http://host/cdn/tables/msd.json.gz", "version": 229 }
  }
}
```

- `file` is used unchanged as the download URL. `CdnAddress` is not added in front of it. Without `CdnAddress`, downloads go to a dummy address and fail.
- A table is downloaded again whenever its `version` differs from the cached one. Newer or older does not matter. Ours are checksums of the content.
- The top-level `version` is then sent as `X-SuperStar-Asset-Version`.
- Keys are class names. `TABLES` in `packages/toolkit/game/tables.ts` maps all of them to the client's short file names. Other keys, such as `URLs`, are ignored.

## What stops the game from starting

- A listed table that fails to download, decode or parse.
- `null` in a number or boolean column. The real tables have none.
- No `AssetPackData` entry. On a first start the client looks up `<file>/common/download.json` and `<file>/en/download.json` (or `kr`). `{"PackFileCount":0,"PackFileSize":0,"UrlMap":{}}` means there are no zip packs, and that is what we serve.
- A failed `Promotion.getNoticePopupData` (`getUpdateNoticeData` in C#). Its `result` has to be a bare list, such as `[]`. An object throws.
- Any image, sound or video in the startup list that fails to download.

A table left out of the context is not fatal by itself, but looking something up in it throws. So the eight tables without data are served as `[]`.

## Media

- Tables hold full URLs. `?v=` is the file's version, and the server ignores it.
- The client changes some image URLs before asking for them:
  - Shop images and the pictures in `emt` get `_enUS` or `_koKR` before `.png`. Those in `cet`, and the backgrounds in `emd`, do not.
  - Items in `cet` are 140 × 140, but the item itself only fills about 30 × 30 in the middle. Backgrounds are 1100 × 590, and banners in `emt` 1136 × 260. [missions.md](missions.md#missions-of-an-event) has the sizes for events with missions.
  - Card edges (`ThemeTypeData`) get `_Large`, `_Small`, `_Collection` or `_Zoom`.
- Card edges are 270 × 360 in `_Large`, with the card at 22, 21 and 226 × 318 in size. The basic ones are only as large as the card. `_Small` and `_Collection` are 116 × 156, with the card at 11, 12 and 94 × 132 in size. That is larger than its photo of 85 × 120, because the game stretches those. The letter, the stars and the dark parts belong to the picture.
- Cached files are named after the row's code, for example `dslkjfsdalhh/1001.a.bytes` for a song. `COLUMNS` in `packages/toolkit/game/tables.ts` lists these rules.
- Live theme images are stored byte-reversed in the cache but served normally.
- The client keeps a picture under the code of its row. It only asks for it again when the number after `?v=` changes, not when the rest of the address does (**seen live**).

## The dump

`content/dump` holds what the original game downloads, in a form that does not depend on where it comes from. Git ignores it.

- **`tables/<name>.json`** is a table as plain JSON, with the original addresses in it. The names are the class names, such as `tables/MusicData.json`, and `TABLES` in `packages/toolkit/game/tables.ts` lists all 82. Our dump has 74 of them, and the others are served as `[]`.
- **`files/<path>`** is a download, by its path on the CDN. `http://d3exy8s96shf22.cloudfront.net/resources/images/card/a.png?v=2` is `files/resources/images/card/a.png`.

Missing files get a stand-in, an empty picture or silence. `missing.json` lists them after a build, so a better dump only needs more files in the right places.

**`sslo dump <build.apk>`** makes it from a fan-made build that carries the downloads (`game/dump.ts`). It has been tried with one, `build11`. That build holds the cache of a phone, where the client had renamed every file, and tables in three versions. The build is only read. Never install one.

**Our dump has four pictures from another build,** because `build11` put a logo over them: `c_l_wow_choerry.png`, `c_s_wow_choerry.png` and both with `_prism`, in `files/resources/live/2023/0112/choerryWOW`. In `tables/CardData.json`, their `?v=` is 23011201, and 23011203 for prism, as in the original.

The original's own list of files, which came with the same build, says that 273 of the 756 files we lack never existed. Most are `_Zoom` pictures of card edges.

## Building the CDN

`sslo build tables` (`packages/toolkit/game/assets.ts`) writes `cdn/` into `work/`, or into the folder in `GAME_FILES`:

- `context.json` is the `result` for `checkAssetBundle`.
- `index.json` maps a path below the base URL to a file, as the server sees it.
- `tables/` holds the tables with the address from `PUBLIC_URL`.
- `missing.json` lists every original URL we have no file for.

It also writes `catalog/`, the same tables as plain JSON. The server reads its rules and prices from there when it starts, so restart it afterwards. `CONTENT_ROOT` tells the server where to find `work/` and `content/`, if not in the repository.

Numbers keep the way they were written, such as `7.0`, because the client may tell it from `7`.

## What the build tool changes

| Table                                 | Change                                                                               | Why                                                                |
| ------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| `add`, `acd`                          | Repeats 2024 for every year until the end of 2030                                    | The lobby crashes on a day without a row                           |
| `mrc`                                 | Repeats the tiers of April 2024 for each month from December 2026 to the end of 2030 | The game shows no reward for a month without rows                  |
| `wrc`                                 | Adds a season for each quarter from October 2026 to the end of 2030                  | There is no "World Record" window without one                      |
| `mss` 0 to 5                          | `conditionCode` 108, 106, 107, 102, 103, 105 instead of 210, 200, 256, 320, 210, 210 | The fan build changed them, so the daily missions had wrong links  |
| `mss` 2                               | `descLocale` 70004107 instead of 70004106                                            | The fan build's text does not name the song                        |
| `lcd` 200200001, 200200002, 114004403 | Adds texts                                                                           | Popup 6058 for ended missions and the "Disconnect" button had none |
| `msd`                                 | Counts the notes from the charts                                                     | The numbers were wrong for 21 charts, and stars depend on them     |
| `gcd` 50, 51, 52                      | false                                                                                | Hides the Google, Facebook and Apple buttons                       |
| `mgd`                                 | Renames the column `localeName` to `integrateLocale`                                 | That is what the client reads                                      |
| `smp`, `dis`, `dcs`                   | See [shop.md](shop.md#tables-we-change)                                              | Nothing is sold for real money, and no tab hangs                   |

Every address of the original CDNs also becomes one of ours.

## What is missing

All 97 songs have their audio, preview and three charts. 756 URLs have no file:

| Table  | Missing | What it is                                                      |
| ------ | ------- | --------------------------------------------------------------- |
| `ttd`  | 345     | `_Zoom` card edges                                              |
| `rcs`  | 258     | Descriptions of shop offers                                     |
| `lcd`  | 117     | Result and help images inside texts, 13 in each of 9 languages  |
| Others | 36      | Live theme clips and sounds, league tips, a few icons and links |

Missing images and sounds are answered with a blank image or silence, because a 404 can stop the game from starting.
The client caches these stand-ins. If a real file turns up later, its `?v=` has to change.

## Groups and members

- `grd` holds groups, `atd` their members, and `msd.groupData` the group whose cards play a song. `msd.artistCode` lists the members again.
- `grd.equipableSlot` is the number of places in a deck. `gcd` 38 has the theme bonus for up to 12.
- A member has another number in every group. The rows of one person share their texts for the name, birthday and debut.
- Groups with 3 `atd` rows of the same person are solo artists. `position` tells their cards apart: 0 vocal, 1 dance, 2 rhythm.
- `atd.emptyImageLarge` and `emptyImageSmall` stand for cards the player does not have. They keep 24% of the colour and 54% of the brightness of a photo, with the sign of the album at the top left. The name is at the bottom right of the large one, and in the middle of the small one. The outermost pixels of the small one are fully transparent.
- Small cards of all kinds show the photo 9% larger than the large ones, around the same centre.
- `msd.image` is the picture behind the notes, 1024 × 1024. It fills the width of the screen, so phones only show the middle. All songs of an original group have the same one. The client gets it with the song, and asks again when its `?v=` changes.
- Groups whose number does not end in 001 were for events. They have no cards or songs. Groups from the admin panel have numbers from 50,001 on.
- New groups, members and edges work without a change to the app. A group without songs is fine too (**seen live**).

## Wallpapers, profile pictures and artist packs

| Table        | What it is                                                                                                  | More                                |
| ------------ | ----------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| `lbg`, `lbs` | 76 wallpapers with their pictures, and how the shop lists each                                              | [shop.md](shop.md#lobby-wallpapers) |
| `prd`        | 753 profile pictures. `eventType` is the set, or 0 for the 111 that everyone has. The others are in 90 sets | [shop.md](shop.md#profile-picture)  |
| `cpy`        | Names of things that were sold together. Sets of profile pictures have the same number here                 |                                     |
| `atp`, `ats` | 11 artist packs, and three rows for each in the shop. The column for the end of the sale is `SellEndAt`     | [shop.md](shop.md#artist-packs)     |

- `lbs.analyticsData` has the right name of each wallpaper. `lbg.bgName` is wrong in some rows.
- `voicePreview` and the other clips of `atp` are lists, but all originals have exactly one clip in each. `voiceTierUp` is empty everywhere.
- The panel's changes to these tables are in `apps/server/src/content`, with numbers above those of the originals: wallpapers and [offers](shop.md#recommended-offers) from 10,001 and 20,001, sets and pictures from 50,001, artist packs from 1,001.

## About the data

- The tables come from a 3.12.3 build. Every column type fits the 3.12.4 classes.
- `MajorGroupData` looks like the fan build's own work (**unconfirmed**). The rest matches what its client had cached, plus the ARTMS and Chuu songs, cards and themes that were added to it. The two ARTMS songs have small wide pictures behind the notes, one each.
- The fan build's changes to event dates (`*_patched.json`) and to one setting (`GameConfigData` 60010) are not used.
- Every event and shop offer has ended. In `emt` they even end a minute before they start, see [missions.md](missions.md#8-events). Of the attendance schedules, only play time (`AttendanceManagementData` code 2) is still open. A publication adds [ours](missions.md#calendars-of-events-and-for-new-players).

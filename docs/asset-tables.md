# Data tables and CDN files

How 3.12.4 gets its data tables and media, and how `packages/toolkit/build_assets.py` recreates them from the fan build in `work/fan`.
Everything is read from `libil2cpp.so` and checked against the real files, unless marked **unconfirmed**.

## Table file format

`gzip( base64( AES-256-ECB, PKCS7 ( UTF-8 JSON ) ) )`

- The JSON is an array of row objects. Missing keys keep their default, unknown keys are ignored, names are case-insensitive.
- ECB has no IV. The key is a 32-character string in `CipherSimple.open`. It is the same one that the game encrypts its requests with, so the server can make tables too. The build tool finds it in the game's metadata.
- `AssetURLData` is the exception: no gzip, and the JSON is one object of `{url: size in bytes}`. The client only uses it to show download sizes.
- Send `.json.gz` files as they are. A `Content-Encoding: gzip` header would make Unity unpack them a second time (**unconfirmed**).
- All 7 tables in `work/fan/cache/data` decode this way.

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

- `file` is used unchanged as the download URL. `CdnAddress` is not added in front of it.
- A table is downloaded again whenever its `version` differs from the cached one. Newer or older does not matter.
- The top-level `version` is then sent as `X-SuperStar-Asset-Version`.
- Keys are class names. `TABLES` in `packages/toolkit/build_assets.py` maps all of them to the client's short file names. Other keys, such as `URLs`, are ignored.

## What stops the game from starting

- A listed table that fails to download, decode or parse.
- `null` in a number or boolean column. The real tables have none.
- No `AssetPackData` entry. On a first start the client looks up `<file>/common/download.json` and `<file>/en/download.json` (or `kr`). `{"PackFileCount":0,"PackFileSize":0,"UrlMap":{}}` means there are no zip packs.
- A failed `Promotion.getUpdateNoticeData`. The loading screen waits for a successful `{"noticeInfo":[],"version":0}`.
- Any image, sound or video in the startup list that fails to download.

A table left out of the context is not fatal by itself, but looking something up in it throws. An empty `[]` is safer, so eight tables with no data are served that way.

## Media

- Tables hold full URLs. `?v=` is the file's version, and the server can ignore it.
- The client changes some image URLs before asking for them:
  - Shop and event images get `_enUS` or `_koKR` before `.png`.
  - Card edges (`ThemeTypeData`) get `_Large`, `_Small`, `_Collection` or `_Zoom`.
- Card edges are 270 × 360 in `_Large`, with the card at 22, 21 and 226 × 318 in size. The basic ones are only as large as the card. `_Small` and `_Collection` are 116 × 156, with a card of 85 × 120. The letter, the stars and the dark parts belong to the picture.
- Cached files are named after the row's code, for example `dslkjfsdalhh/1001.a.bytes` for a song. `COLUMNS` in the build tool lists these rules.
- Live theme images are stored byte-reversed in the cache but served normally.
- The client keeps a picture under the code of its row. It only asks for it again when the number after `?v=` changes, not when the rest of the address does. Tried in the game.

## Building the CDN

`python3 packages/toolkit/build_assets.py http://10.0.2.2:8080/cdn` takes about 3 seconds and writes `work/cdn/`:

- `context.json` is the `result` for `checkAssetBundle`.
- `index.json` maps a path below the base URL to a file in this repository.
- `tables/` and `media/` hold generated files.
- `missing.json` lists every original URL we have no file for.

Table versions are checksums, so changing the data or the base URL makes the client download again.

## What is missing

All 97 songs have their audio, preview and three charts. 1665 URLs have no file:

| Table               | Missing | What it is                                                      |
| ------------------- | ------- | --------------------------------------------------------------- |
| `rcs`, `sts`, `spi` | 1265    | Banners for shop offers, many of them only the Korean version   |
| `ttd`               | 345     | `_Zoom` card edges                                              |
| `lcd`               | 17      | Result and help images inside texts                             |
| Others              | 38      | Live theme clips and sounds, league tips, a few icons and links |

Missing images and sounds are answered with a blank image or silence, because a 404 can stop the game from starting.
The client caches these stand-ins. If a real file turns up later, its `?v=` has to change.

## Groups and members

- `grd` holds groups, `atd` their members, and `msd.groupData` the group whose cards play a song. `msd.artistCode` lists the members again.
- `grd.equipableSlot` is the number of places in a deck. `gcd` 38 has the theme bonus for up to 12.
- A member has another number in every group. The rows of one person share their texts for the name, birthday and debut.
- Groups with 3 `atd` rows of the same person are solo artists. `position` tells their cards apart: 0 vocal, 1 dance, 2 rhythm.
- `atd.emptyImageLarge` and `emptyImageSmall` stand for cards the player does not have. They keep 24% of the colour and 54% of the brightness of a photo, with the sign of the album at the top left. The name is at the bottom right of the large one, and in the middle of the small one. The outermost pixels of the small one are fully transparent.
- Small cards of all kinds show the photo 9% larger than the large ones, around the same centre.
- `msd.image` is the picture behind the notes, 1024 × 1024. It fills the width of the screen, so phones only show the middle. All songs of a group have the same one. The client gets it with the song, and asks again when its `?v=` changes.
- Groups whose number does not end in 001 were for events. They have no cards or songs.
- New groups, members and edges work without a change to the app. A group without songs is fine too. Tried in the game.

## About the data

- The tables come from a 3.12.3 build. Every column type fits the 3.12.4 classes.
- `MajorGroupData` looks like the fan build's own work (**unconfirmed**), and the build tool renames one of its columns to what the client reads. The rest matches what its client had cached, plus the ARTMS and Chuu songs, cards and themes that were added to it.
- The fan build's changes to event dates (`*_patched.json`) and to one setting (`GameConfigData` 60010) are not used.
- Every event and shop offer has ended. One attendance schedule (`AttendanceManagementData` code 2) and 10 shop tabs are still open.

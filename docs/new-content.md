# New content

How to add something the original game never had: a song with its beatmaps, cards, a border, a theme, the art of an album, and the names for all of it.

Where another document has the details, this one links to it. Facts about songs come from the 3.12.4 client's code and from measuring the 97 songs in `work`. One new song has been [played in the emulator](#tried-in-the-game). Guesses are marked **unconfirmed**.

## At a glance

| What                         | You provide                                             | Who makes the rest                             | In the panel today  |
| ---------------------------- | ------------------------------------------------------- | ---------------------------------------------- | ------------------- |
| [Card](#cards)               | A photo in the shape of a card                          | The panel: all sizes and the prism card        | Yes                 |
| [Border](#borders)           | A design, or two colours                                | The panel: letters, stars and all five grades  | Yes                 |
| [Theme](#themes)             | A name, photos of the members, a border                 | The panel: lettering and shop pictures         | Yes                 |
| [Album](#album-and-era-art)  | Name, members, emblem, cover, background, album picture | The panel: sizes, and stand-ins if you skip it | Yes                 |
| [Song](#songs)               | The full song as FLAC, title, track number, date, genre | `packages/toolkit/songs`: audio and beatmaps   | Yes                 |
| [Beatmaps](#beatmaps)        | Your ears: is it in time, is it fun?                    | A first version is generated                   | Yes, with an editor |
| Profile pictures for players |                                                         |                                                | No                  |
| Backgrounds for the lobby    |                                                         |                                                | No                  |

## A new album, in order

1. **Group.** Add the album under "Groups" with the members who took part in it. Check this first: HaSeul is not on Hyper-Ego.
2. **Emblem, cover and background** of the group. They are easy to forget, because the panel draws stand-ins.
3. **Border**, if the theme gets its own.
4. **Cards a player does not own,** one for each member of the album.
5. **Theme** with a card for each member. A new group only reaches players once each member has a card in a released regular theme.
6. **Songs.** Cards of a group without songs can be collected, but not played.
7. **Publish.** [admin.md](admin.md#when-something-new-comes-out) lists what can hold something back.

## Names

The original studio was not consistent. These rules follow its most common way. For things the original game never had, there is no name to copy, so `<group>_<title>` is our own suggestion.

| What                  | Rule                                                                       | Example                              |
| --------------------- | -------------------------------------------------------------------------- | ------------------------------------ |
| Theme folder          | What follows `theme_l_` or `c_l_` in the game's own files                  | `double_plus`, `xx`, `artms_va`      |
| Theme folder, if new  | `<group>_<title>`                                                          | `loossemble_sensitive`               |
| Member folder         | Small letters without spaces                                               | `kimlip`, `gowon`                    |
| Song                  | `<group>_<title>`                                                          | `artms_pixel_memory`                 |
| Files of a song       | `<song>.ogg`, `<song>_preview.ogg`, `<song>_4.seq`, `_7.seq` and `_13.seq` | 4, 7 and 13 are the numbers of lanes |
| Second version        | A prefix                                                                   | `close-up-card.jpg`                  |
| File it was made from | `original`, or `-original` at the end                                      | `original.jpg`, `cover-original.jpg` |

- Small letters, numbers and underscores only. The game's brackets and capitals, as in `[Flip_that]`, are left out.
- These names are only for us. The panel serves uploads under a checksum, and players see the names from the panel.

**Where things are kept:**

| Folder                     | What                                                    | In git |
| -------------------------- | ------------------------------------------------------- | ------ |
| `custom/<theme>/<member>/` | `card.jpg`, `portrait.jpg` and the untouched `original` | yes    |
| `custom/<theme>/border/`   | The border and its design                               | yes    |
| `custom/<theme>/group/`    | Emblem, cover and background of the album               | yes    |
| `content/music/`           | Songs as you bought them                                | no     |
| `content/songs/<song>/`    | What the scripts make of them                           | no     |

Every picture gets a row in [custom/README.md](../custom/README.md): what it is, the page it came from, and what we changed.

**Numbers.** The panel gives new groups, members, themes and cards numbers from 50,001 on, and borders from 1,001 on. **Songs cannot follow that rule.** The game keeps their number in 16 bits, so 32,767 is the highest. The originals end at 24,002, so new songs should start at 30,001.

## Cards

[custom/README.md](../custom/README.md) shows finished examples. The places and shares for the face and the portrait are judged by eye next to the original cards, not measured. Chuu's six cards have not been checked in the game yet.

- **Find the right photo shoot.** This matters more than anything else. Put all cards of the theme next to each other, note outfit, background and light, and look for that set. A photo from the right shoot rarely needs new colours.
- **Look for a better copy.** The same photo often exists larger and without text, for example on dbkpop.com. The LOONA fan wiki hands out recompressed copies unless the address ends in `?format=original`.
- **Shape:** crop to 226 : 318 yourself. The panel cuts off whatever sticks out.
- **Size:** at least 450 × 640 pixels after cropping. More than 1650 × 2322 gains nothing.
- **Face:** near x 112, y 122 of 226 × 318, where the light of prism cards leaves an oval clear. The hair begins 30 to 50 pixels below the top, and hair to chin takes 40 to 50% of the height. In very close photos, the dark band with the name begins right below the mouth.
- **Leave out** logos, watermarks and small print. Concept photos have them at the top centre and at the bottom.
- **Changing colours:** compare a plain area, such as the wall, with the other cards. Skin, lips, wall and clothes each need their own correction. Look at the face enlarged afterwards.
- **Portrait:** a square from the same photo, with the head filling about 80%. The panel cuts the circle.
- **Prism cards** come from the panel. Only change the prism light in `apps/admin/src/assets/draw-prism-layer.ts`, never in the picture.

**Done when** the person is easy to recognise at 85 × 120 pixels, no logo is left, and the source is in `custom/README.md`.

### Cards a player does not own

A darkened, almost grey card stands for each one that is missing. [asset-tables.md](asset-tables.md#groups-and-members) has the exact look.

- **One for each member and album,** not for each theme. All themes of an album share it, and there is no prism version.
- **The photo** is the member's card from the first theme of the album, so use the same `card.jpg`.
- **What is on it:** the sign of the album at the top left and the name at the bottom. On solo albums, the label follows the name on the large picture, and is below it on the small one.
- **In the panel:** open the album under "Groups" and click on the empty place of the member. The panel draws both sizes from the photo.
- **Upload the emblem first,** because it is drawn into the picture. After a new emblem, upload the photos again.
- **Do not skip it.** A member who joins an album brings along the picture of an older one, with the wrong photo and the wrong sign.

**Still to do:** the pictures of all our albums were tried in the game with a test database. They still have to go into the real panel. For the three places of Chuu's own album, her cards from the fan build are good enough as photos.

### Vocal, Dance and Rhythm

These labels are only for solo artists. A deck needs at least three cards, so a solo artist has three of the same person, and the labels tell them apart.

|                     | Group album         | Solo album                                       |
| ------------------- | ------------------- | ------------------------------------------------ |
| Cards in a theme    | One for each member | Three of the same person, plus their prism cards |
| Photos you need     | One for each member | Three different ones                             |
| Name on the card    | HeeJin              | HeeJin Vocal, HeeJin Dance, HeeJin Rhythm        |
| Ending in the files | `_heejin`           | `_heejin_v`, `_heejin_d`, `_heejin_r`            |
| `position` in `atd` | Empty               | 0 vocal, 1 dance, 2 rhythm                       |

- **Never on group albums,** also not on those of a unit such as yyxy or ARTMS. The fan build got that wrong.
- **In the panel,** a group with a single artist becomes a solo group with three places, always in this order.
- **The label is part of the picture with the name,** `nameImage` in `atd`. The original game has them for all twelve members but Chuu, such as `artistname_heejin_v.png`. A new solo album takes over the pictures of an earlier one, so it has these too. For everyone else, the panel draws the name with its label.
- **Upload the grey cards of all three places.** Until then, they show the photos and the sign of the earlier album.
- **Chuu's own album** came from the fan build without labels. Each of her three places gets one when you upload its grey card.
- **After a new name for an artist,** the panel draws the labels again as well.
- **In `custom/`,** the position takes the place of the member: `custom/heejin_savior/vocal/card.jpg`. This is our own suggestion.

The next ones are HeeJin's K and sAvioR, Kim Lip's Can You Entertain?, JinSoul's Ring of Chaos and Choerry's Pressure. Their songs are [made](#the-songs-we-have), their pictures are not. Each is an album of its own with 3 cards, an emblem, a cover, a background and at least one song.

## Borders

[card-borders.md](card-borders.md) explains how to draw one. What it does not say yet, measured on a screenshot of the game:

- The name of the theme is above the name of the artist, at the bottom right.
- Grade R has the level as a number below the gold star, at about x 40–55, y 312–340.
- The emblem is at about x 180–232, y 38–90.

Try rough drafts on real cards before finishing one. Other colour tables give a new material without new shapes, so try those first.

**Done when** `bun run preview:border <theme>` looks right for every grade, on normal, prism and small cards, with a dark and a light photo, and nothing touches the edge of the picture.

## Themes

A theme is a set of cards for one group. [admin.md](admin.md#what-players-collect) explains regular and limited ones, which cannot be changed into each other later.

- The name appears as [lettering](#lettering), which the panel draws.
- Limited themes also need pictures for the shop. The panel draws those too.
- **Profile pictures** are separate. The original game had 753 of them (`prd`, 122 × 122), usually one for each member and theme, and players pick one for their own profile. New themes do not get any yet. The table would need new rows, and 111 of the originals are free for everyone.

### Lettering

The game shows the name of a theme as two pictures:

|                                               | On cards, 149 × 22                  | Below decks, 233 × 45           |
| --------------------------------------------- | ----------------------------------- | ------------------------------- |
| Regular themes, such as Hi High and Butterfly | Gold (`255, 198, 0`), upright, bold | White with a soft glow, centred |
| Limited themes, such as HEAT and Where you at | A design of its own for each theme  | The same as for regular ones    |

- **The name on cards ends at the right edge,** because the name of the artist is right below it. The fan build has white names on the left for its five themes.
- **For a regular theme, there is nothing to do.** The panel draws both when you make the theme or change its name.
- **For a limited theme, a design of your own is worth it.** The panel only draws a plain white one in italics. Make a picture with a transparent background, best in the shape of the place, and with the letters touching the right edge. Up to four times the size is useful.
- **In the panel:** open the theme and click on one of the two pictures under "Lettering". "Draw again" goes back to the one from the panel.
- A new name replaces both pictures, also your own ones.

**Done when** the name can be read on a card in the game, at all five grades.

## Album and era art

| Picture                  | Size        | Where players see it                                           | Table        |
| ------------------------ | ----------- | -------------------------------------------------------------- | ------------ |
| Emblem of the group      | 86 × 86     | At the top right of its cards                                  | `grd`        |
| Cover of the group       | 480 × 264   | In the card book                                               | `grd`        |
| Album picture of a song  | 256 × 256   | In the song list, while loading, and with results              | `msd.album`  |
| Background of a song     | 1024 × 1024 | Behind the note lanes                                          | `msd.image`  |
| Portraits                | 122 × 122   | Profiles of the artists                                        | `atd`        |
| Background for the lobby | 1024 × 1024 | In the lobby. Not in the panel. Also needs a 226 × 226 picture | `lbg`, `lbs` |

The new emblems of Hyper-Ego and DALL and the cover of Hyper-Ego have not been seen in the game yet.

- **Emblem:** the album's own title or sign, white on transparent. The panel cuts a circle, so keep the corners empty. Make thin lines a bit bolder.
- **Cover:** a wide photo with the faces in the upper half. In a tall group photo, a wide crop loses someone.
- **Album picture:** the square cover of the album. The originals have a thin frame in the album's colour.
- **Background:** the originals are a photo in the middle that fades into its own blurred colours above and below. The lanes cover a triangle from the top centre to the lower corners, so faces belong beside it.
- **Album colours:** each song has a background and a text colour for its place in the list. The table has them as `0x1c3f43FF`: red, green, blue, and `FF` at the end. The originals were chosen by hand, and solo albums mostly have the colour of the artist, such as yellow for HyunJin and green for HaSeul. We use pink (`#d9478a`) for HeeJin, red (`#b8202f`) for Kim Lip, blue (`#1f4fae`) for JinSoul and purple (`#6f3f9c`) for Choerry. HeeJin's album K keeps the slate blue of its cover (`#4d5e72`).

**One look for each album.** All songs of a group share the album picture, the colours and the background. The background is on the page of the group. The album picture is on the page of any of its songs, and the panel suggests its strongest colour, which you can change there. It picks white or dark text by itself. New songs in a group of the original game use the picture that is already there.

## Songs

### What a song is made of

One row in the table `msd`, five files (audio, preview and three charts), two pictures and some texts. The five songs of the fan build are made the same way as the originals, so nothing in the app has to change.

| Column                                                       | Allowed                                     | What the game does with it                                                             |
| ------------------------------------------------------------ | ------------------------------------------- | -------------------------------------------------------------------------------------- |
| `code`                                                       | 1 to 32,767                                 | Identifies the song, and names its files in the cache                                  |
| `groupData`                                                  | A group                                     | Whose cards play it. A song without a visible group is not listed                      |
| `artistCode`                                                 | `"[24001,24002]"`                           | Members of the group, for the birthday bonus                                           |
| `localeName`, `localeDisplayGroupName`, `albumName`          | Numbers of texts in `lcd`                   | Title, artist and album. Originals add [Verse 1] to the title                          |
| `trackNumber`, `releaseDate`                                 | Number, milliseconds                        | Song details. The release day also gives a yearly bonus                                |
| `musicType`                                                  | `"0"`, or several as `"3,4"`                | Genres: 0 dance, 1 ballad, 2 pop, 3 R&B, 4 soul, 5 hip-hop, 6 electronica. Never empty |
| `sound`, `previewSound`, `seqEasy`, `seqNormal`, `seqHard`   | Addresses that end in `?v=<number>`         | A file is only downloaded again when the number changes                                |
| `album`, `image`                                             | Addresses, as above                         | [Pictures](#album-and-era-art)                                                         |
| `albumBgColor`, `albumFontColor`                             | `0x1c3f43FF`                                | Colours in the list. Anything else stops the game while it loads                       |
| `easyPatternCount`, `normalPatternCount`, `hardPatternCount` | Up to 32,767                                | Must be the exact number of notes, because our server checks results with them         |
| `twoStarMaxMiss`, `threeStarMaxMiss`, `oneStarMaxMiss`       | 5, 0 and 100 in all songs                   | Missed notes in percent that still earn the stars                                      |
| `isMultiTempo`                                               | true if the chart has several tempos        | Without it, the game scrolls with the first tempo                                      |
| `cardRotation`                                               | 2 for groups, 4 for solo songs, 5 for ARTMS | After how many bars the next cards come up. 0 means 4 (**unconfirmed**)                |
| `orderIndex`                                                 | Whole number                                | Place in the list. The newest songs have the lowest numbers                            |
| `secondOrderIndex`                                           | Whole number                                | Place when sorted by difficulty. Harder songs have higher numbers                      |
| `myrecordQualifyingScore`, `worldrecordQualifyingScore`      | 3,000,000 and 3,500,000 in all songs        | Scores that count for records                                                          |
| `isHidden`, `isLocked`, `displayStartAt`, `priorMusic`       | false, false, null, null in all songs       | [Which songs show](song-loop.md#which-songs-show)                                      |
| `analyticsData`                                              | Text                                        | Not shown                                                                              |

The server also needs the length in seconds (`song_lengths.json`), to refuse results that arrive too early. The game itself reads it from the chart.

**The fan build's songs** (22001, 23001, 23002, 24001 and 24002) have the same columns. What differs: ARTMS has `cardRotation` 5 and a small wide picture as background, several songs share a number in `orderIndex`, the release dates are copied from other songs, and the note counts were wrong until `build_assets.py` counted them.

### Audio

The game plays Ogg Vorbis and nothing else. It uses its own copy of the Vorbis library, so MP3, AAC and FLAC do not work.

|          | Original songs                                                                  | Ours                                                |
| -------- | ------------------------------------------------------------------------------- | --------------------------------------------------- |
| Format   | Stereo, 44.1 kHz, about 110 kbit/s                                              | The same, about 130 kbit/s                          |
| Loudness | −7.3 LUFS in the middle, 80% between −8.6 and −5.6                              | −7.3 LUFS                                           |
| Length   | 69 to 123 seconds, half of them under 87. One full version has 201              | One part of 60 to 95 seconds, plus silence and fade |
| Start    | Usually one bar of silence, then the music. Notes start with it or 2 bars later | One bar of silence                                  |
| End      | Fades out over about 8 seconds after the last note                              | The same                                            |
| Preview  | 12 seconds with a short fade at both ends                                       | The loudest 12 seconds                              |

- **The first beat is the zero of the chart.** Charts have no other way to say where the beat is, so the audio has to be cut exactly on it.
- The chart ends about a second after the audio.
- Homebrew's `ffmpeg` cannot write good Vorbis files. `sndfile-convert` from its package `libsndfile` can. Give it a file with floating point numbers (`pcm_f32le`), because it makes others louder.

This is what `cut.ts` runs for "Hitchhiker", at 150 BPM with the first beat at 0.247 seconds:

```bash
ffmpeg -i song.flac -map 0:a -af "atrim=start=0.247:duration=97.6,asetpts=PTS-STARTPTS,volume=-0.7dB,aresample=44100,alimiter=limit=0.97:level=false:latency=true,afade=t=in:d=0.01,afade=t=out:st=89.6:d=8,adelay=70560S:all=true" -ac 2 -c:a pcm_f32le song.wav
sndfile-convert -vorbis song.wav song.ogg
```

An `ffmpeg` that was built with libvorbis can write the file directly, with `-c:a libvorbis -q:a 4`.

## Beatmaps

### Can we write charts the game accepts?

Yes, as far as that can be shown without the game. [charts.md](charts.md) describes the format, and `packages/toolkit/songs/check.ts` proves that we understand it. It takes only the tempo and the notes of each chart, works out everything else again, and compares the bytes:

- **262 of 291 charts are identical.** This includes the rounding of the original editor.
- **23 differ in one number,** the count of beats, which is 0 in the original and which the game does not use.
- **6 differ because another program wrote them,** the ones for ARTMS from the fan build.
- A chart with one changed note reads back as intended. `seq.py`, which was written separately, also reads our new charts.

### How the original charts are made

Measured in the 92 songs of the original studio, or in the 88 of them with one tempo and four beats in a bar:

|                                   | Easy        | Normal     | Hard       |
| --------------------------------- | ----------- | ---------- | ---------- |
| Lanes                             | 4           | 7          | 13         |
| Notes in a second, typical        | 1.7         | 3.4        | 6.0        |
| Notes in a second, 80% of songs   | 1.4 to 2.5  | 2.5 to 4.4 | 4.5 to 8.0 |
| Most notes within one second      | 4           | 8          | 14         |
| Holds, as a share of what you hit | 27%         | 32%        | 34%        |
| Holds that slide to another lane  | none        | 69%        | 71%        |
| Moments with two notes at once    | almost none | 3%         | 33%        |
| Starts on a quarter of a beat     | 96%         | 94%        | 94%        |

- **An easy chart is a harder one with notes left out.** 91% of the easy notes are also in normal, and 96% of the normal ones in hard.
- **Lanes do not follow the melody.** Higher sounds go right in 49 to 52% of the cases, which is chance. Lanes follow the hands: in easy, 78% of the notes switch between left and right.
- **Holds fill gaps.** With more than a beat until the next note, most easy notes are holds.
- **Hard is full of flicks,** holds of an eighth of a beat that slide a lane or two.
- Rhythms repeat from bar to bar, but lanes hardly ever do.
- Never more than two notes at once.

### Ways to make one

| Way                                          | For                                                                           | Against                                                                                   |
| -------------------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Generate all of it                           | A song takes seconds. In time, if the tempo is right                          | No idea of a chorus or a joke. Misses what makes a chart fun                              |
| Import from an editor, such as osu!mania     | Good editors exist, and people know them                                      | They have no holds that slide between lanes, which most long notes in normal and hard are |
| Place every note by hand in our own editor   | The best charts, like the original studio                                     | Several hundred notes for each song, three times                                          |
| **Generate, then correct in our own editor** | Starts with something playable in the right style, and a person adds the rest | Needs an editor of our own, which we built                                                |

**We generate them, and correct them in an editor of our own.** Both are in `packages/beatmaps`, which has no part that only runs on a server, so the panel uses the same code as the scripts:

- `beats.ts` finds the tempo and the bars, and `part.ts` chooses which part of the song is played.
- `features.ts`, `network.ts` and `generate.ts` place the notes. `style.ts` has the habits of the original charts.
- `chart.ts` and `seq.ts` check charts and write them for the game.
- `edit.ts` holds what the editor can do with notes.

The editor is `apps/admin/src/components/beatmap-editor.tsx`. It plays the song with a click on every note, and lets you add, move, bend and delete notes, generate a part again, and undo everything. It refuses to save what the game could not play. It is on the page of each song.

### How good are generated ones?

The generator learned from 88 original songs. To test it fairly, it made charts for songs it had not learned from, and we compared them with the original ones (`learn.ts check`):

|                                               | Easy        | Normal      | Hard        |
| --------------------------------------------- | ----------- | ----------- | ----------- |
| Our notes that are where the original has one | 61%         | 65%         | 74%         |
| By chance                                     | 17%         | 27%         | 37%         |
| Notes, ours and original                      | 161 and 168 | 305 and 311 | 500 and 552 |
| Faults that the game could not play           | 0           | 0           | 0           |

- Two people would not make the same chart either, so 100% is not the goal. More training did not improve it.
- **Tempo:** exact in 88 of 91 songs, and half or double in the other 3. The beat was right in all 91, usually within 12 ms. The first beat of the bar was right in 81.
- **Songs that change their tempo** are not supported. The file format and `seq.ts` can do it.
- **Easy** follows all the rules of the originals, because they are simple. **Hard** is simpler than the originals: it has no other notes during a long hold, which a third of the original ones have.
- These numbers do not say whether a chart is fun. Somebody has to listen and play.

### The songs we have

| Song                             | Album              | Track | Released   | BPM | Length | Easy | Normal | Hard | Remarks                                                     |
| -------------------------------- | ------------------ | ----- | ---------- | --- | ------ | ---- | ------ | ---- | ----------------------------------------------------------- |
| Hitchhiker's Guide to the Galaxy | DALL               | 4     | 2024-05-31 | 150 | 1:40   | 203  | 392    | 652  |                                                             |
| Birth                            | Birth              | 11    | 2024-05-31 | 85  | 1:31   | 131  | 257    | 409  | Without the first 8 bars, and with `--amount 1.2`           |
| Virtual Angel                    | DALL               | 2     | 2024-05-31 | 166 | 1:42   | 202  | 403    | 703  | Replaces the fan-made charts                                |
| Icarus                           | Club Icarus        | 2     | 2025-06-13 | 104 | 1:25   | 127  | 263    | 420  |                                                             |
| Goddess                          | Club Icarus        | 4     | 2025-06-13 | 175 | 1:27   | 165  | 349    | 616  |                                                             |
| BURN                             | BURN               | 2     | 2025-04-04 | 108 | 1:40   | 165  | 309    | 522  |                                                             |
| Blue Blood                       | Hyper-Ego          | 3     | 2026-08-07 | 177 | 1:15   | 148  | 286    | 473  | Replaces the fan-made charts                                |
| Pixel Memory                     | Hyper-Ego          | 6     | 2026-08-07 | 90  | 1:26   | 116  | 248    | 390  | The beat moves by a sixteenth after 20 seconds. Listen well |
| Air Force One                    | Version Up         | 2     | 2023-07-12 | 138 | 1:27   | 173  | 327    | 565  |                                                             |
| Algorithm                        | K                  | 2     | 2023-10-31 | 115 | 1:18   | 139  | 267    | 436  |                                                             |
| sAvioR                           | sAvioR             | 1     | 2025-11-13 | 100 | 1:57   | 183  | 355    | 594  | With its whole intro, so it is longer than most             |
| Can You Entertain?               | Can You Entertain? | 1     | 2025-10-16 | 118 | 1:16   | 132  | 249    | 399  |                                                             |
| Ring of Chaos                    | Ring of Chaos      | 1     | 2025-10-23 | 109 | 1:39   | 173  | 321    | 518  |                                                             |
| Pressure                         | Pressure           | 1     | 2025-10-30 | 144 | 1:44   | 215  | 422    | 689  |                                                             |

Titles, tracks and dates come from the bought files. All 14 stay on the beat from start to end but Pixel Memory. The beatmaps are as generated, and nobody has corrected them yet.

**The fan-made charts are worth replacing.** In Blue Blood, 48% of the easy notes are within 30 ms of an eighth note, where chance would give 35% and an original song such as Hi High has 99%. Its files also state about twice the real length, and hard needs three fingers at one point. Virtual Angel is better in time, with 82%. In both, easy and normal show 13 lanes, and easy has no holds. The song in the game is also the demo version of Blue Blood.

### Making one

```bash
bun packages/toolkit/songs/make.ts "content/music/<album>/<song>.flac" artms_pixel_memory
```

This writes the audio, the preview, three charts and a page to `content/songs/artms_pixel_memory/`. Open the page to hear the song with a click on every note. Then correct what is wrong and run it again:

| Option         | When                                                                               |
| -------------- | ---------------------------------------------------------------------------------- |
| `--bpm 90`     | The tempo is wrong                                                                 |
| `--beats 1`    | The bars begin on the wrong beat. `0.5` moves them by half a beat                  |
| `--skip 8`     | The intro is long. This leaves out the first 8 bars                                |
| `--bars 32`    | The song should be shorter or longer. Otherwise it ends where a new section begins |
| `--amount 1.2` | It needs more notes, or fewer with `0.8`                                           |

**Check that the first chorus is in it.** The script does not know what a chorus is. sAvioR ended before it, so it needed `--bars 44`. If you skip a part of the intro, begin where a new part of the music does, not in the middle of one. Nine of ten original songs are between 70 and 106 seconds long.

`learn.ts` learns from the original songs again and writes `packages/beatmaps/src/model.json`. It holds weights and statistics, and no charts.

## Adding a song in the panel

1. Run `make.ts`, and listen to the page it writes.
2. Under "Songs", click on "New song". Fill in the title, track number, date, genre and group, and choose all `.ogg` and `.seq` files of the song at once.
3. Correct the beatmaps on the page of the song.
4. The first song of a new album also needs an album picture there. Until then, it waits.
5. Publish.

The panel refuses audio that the game cannot play, charts that need three fingers or have the wrong lanes, and files that are not from the same song.

**Songs of the original game** can get new audio and beatmaps too, on their own page. That is how Blue Blood and Virtual Angel get ours. The editor also opens the original beatmaps, except for songs that change their tempo and the fan-made ones of ARTMS.

### Publishing and taking back

- A song comes with the next publication once its group is live and has a picture of the album.
- **Published songs are never removed,** because players have records and favourites for them. "Hide in the game" takes one out of the list, and their records stay.
- **A better beatmap** is a new file with a new address. Players get it when they open the game the next time. Until then, their results count with the beatmap they have.
- **Going back** means uploading the earlier files again. They are still in the database, but the panel has no list of them yet.
- A new song can be the song of the day from the next day on.

### How it works

- `song_details` holds what the panel knows about a song, and `song_files` the audio and charts. Songs without a row there are as in the game's files.
- `catalogTables.ts` adds the rows to `msd`. New songs have numbers from 30,001 on, and texts from 430,000,000 on.
- `LiveContent.knownSongs` are the songs in the publication the player logged in with. The server takes note counts and lengths from there. The league shows −1 for songs that a player's game does not know, because its screen hangs otherwise.

**Known gap:** the game says that the download of a new song has 0 MB, because `AssetURLData` does not list it. It only shows that number.

## Tried in the game

Goddess was added in a test copy of the panel and played in the emulator, with a program that touches the lanes at the times in the beatmap:

- It is at the front of the song list, with its picture and colours. The download works.
- All three beatmaps run to the end, with 4, 7 and 13 lanes. Lane 0 is on the left. The game counts as many notes as we do: 165, 349 and 616.
- The notes stay in time. On normal, all 349 were "super perfect", from the first to the last. The music did not drift between second 5 and second 76.
- Stars, record and league score are saved, and still there after a restart.
- Once hidden, it is gone from the list. The league and the records still open, and the score stays.
- Blue Blood plays our audio instead of the fan-made one.

**The sound is late in the emulator,** by up to 200 ms on easy and less on harder levels. Original songs are late as well: on hard, Stylish by 9 ms and Satellite by 100, with Goddess in between at 35. So timing by ear has to be judged on a real phone.

**All 14 songs were played in the emulator** on December 24, 2026, each on one level, with the cards, borders and backgrounds of their albums. The game and the server counted the same number of notes for each, and the server accepted every result:

| Song                             | Level  | Notes | Hit |
| -------------------------------- | ------ | ----- | --- |
| Virtual Angel                    | Normal | 403   | 403 |
| Hitchhiker's Guide to the Galaxy | Easy   | 203   | 203 |
| Birth                            | Hard   | 409   | 408 |
| Icarus                           | Normal | 263   | 263 |
| Goddess                          | Easy   | 165   | 165 |
| BURN                             | Hard   | 522   | 522 |
| Blue Blood                       | Hard   | 473   | 473 |
| Pixel Memory                     | Normal | 248   | 248 |
| Air Force One                    | Easy   | 173   | 173 |
| Algorithm                        | Hard   | 436   | 433 |
| sAvioR                           | Normal | 355   | 355 |
| Can You Entertain?               | Easy   | 132   | 132 |
| Ring of Chaos                    | Hard   | 518   | 518 |
| Pressure                         | Normal | 422   | 422 |

**How to play a song by program:** the emulator needs `adb root`. The program watches the first note fall and then touches the lanes at the times of the beatmap. With a complete theme, the game shows an intro with flashing cards for about 13 seconds first, which must not be mistaken for a note. Nothing else should use much of the computer meanwhile, or notes are missed.

**Not tried yet:** the iPhone, and whether the beatmaps are fun.

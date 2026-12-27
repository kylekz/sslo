# New content

How to add an album that the original game never had: its cards, border, art and songs. Follow the steps in order. Each one ends with what has to be true before you go on.

Two finished examples to compare with: `custom/oec_version_up` (three artists) and `custom/heejin_savior` (one artist).

## Before you start

**Ask the project's owner,** because these are their decisions:

- **Which photos.** If an album has several sets of concept photos, send one picture with all of them, each with a label, and let the owner choose. Keep the others for later themes, under a prefix such as `street-card.jpg`.
- **Who is on it.** An album has exactly the artists who took part in it. HaSeul is not on Hyper-Ego, for example.
- **Every download** from the web, with the file, its source and its size.
- **Publishing** to the database the iPhone build plays on. Your own sandbox is always fine.

**You need** Google Chrome, and `ffmpeg` and `libsndfile` from Homebrew. `sips` is part of macOS.

**The name of the folder** is `<group>_<title>` in small letters, numbers and underscores, such as `artms_burn`. Songs are named the same way. Members have their name without spaces, such as `kimlip`. On an album with one artist, `vocal`, `dance` and `rhythm` take the place of the members.

| File in `custom/<folder>/` | What it is                                              | Size in pixels                    | Step                   |
| -------------------------- | ------------------------------------------------------- | --------------------------------- | ---------------------- |
| `<member>/card.jpg`        | The photo on the card                                   | 226 : 318, best 450 × 633 or more | [2](#2-photos)         |
| `<member>/portrait.jpg`    | The face, for the round picture                         | Square, 250 or more               | [2](#2-photos)         |
| `<member>/original.jpg`    | The photo both were made from, untouched                |                                   | [2](#2-photos)         |
| `group/emblem.png`         | The album's sign, white on transparent                  | 688 × 688                         | [3](#3-album-art)      |
| `group/cover.jpg`          | A wide photo for the card book and behind the notes     | 1920 × 1056                       | [3](#3-album-art)      |
| `group/album.jpg`          | The album cover, for the list of songs                  | Square, 600 to 1500               | [3](#3-album-art)      |
| `group/…-original.jpg`     | What the emblem and the cover were made from, untouched |                                   | [3](#3-album-art)      |
| `border/border.png`        | The border of the cards                                 | 1080 × 1440                       | [4](#4-border)         |
| `album.json`               | Names, artists and songs                                |                                   | [6](#6-into-the-panel) |

Make the folders with `mkdir -p custom/<folder>/{group,border,<member>,<member>}`. The panel makes everything else: all sizes, prism cards, letters and stars, the lettering of the theme, and the grey cards for what a player does not own.

## 1. Sandbox

```bash
docker compose up -d postgres floci mailpit
docker compose stop caddy
sslo sandbox <name> --seed custom
```

This starts a server and a panel of your own. [emulator.md](emulator.md#1-start-a-sandbox) explains it. Without the files in `content/seed`, use `--seed retail`. Then you have only the original game, until you [add our albums](../README.md#our-albums-with-your-music), and cannot [save the seed](#8-into-the-seed). Run the `export` line it prints in every terminal you use. You need the sandbox from step 6 on.

**Done when** it prints "is running".

## 2. Photos

One photo for each artist, all from the same photo shoot. For one artist, three different photos from the same shoot.

- **The right shoot matters most.** Put all photos next to each other and compare outfit, background and light. Be sure who is who: find a source that names them.
- **Look for the best copy.** The same photo often exists larger and without text, for example on Soompi or dbkpop.com. The LOONA fan wiki hands out smaller copies unless the address ends in `?format=original`.
- **Save it as `original.jpg`** exactly as you found it.

**The card** is cut out of it in the shape 226 : 318. The panel refuses any other shape.

- The middle of the face is near x 50%, y 38% of the card. The hair begins about 12% below the top, and from hair to chin it takes 40 to 50% of the height. If the photo ends just above the head, less space is fine.
- So measure in the photo where the hair begins and where the chin ends. The card is as high as that distance divided by 0.45, and its top is 12% of its height above the hair.
- Leave out logos, watermarks and small print. They are often at the top centre and at the bottom.
- A dark band with the name covers the lowest quarter. In close photos, it begins right below the mouth. A lighter one covers the top fifth, so keep the eyes below it.
- Colours rarely need a change. If one photo differs from the others, compare a plain area, such as the wall, and look at the face enlarged afterwards.

**The portrait** is a square from the same photo. The head fills about 80% of it. The panel cuts the circle.

```bash
sips --cropOffset <y> <x> --cropToHeightWidth <height> <width> original.jpg --out card.jpg
```

`<y>` and `<x>` are the top left corner. Use 1 instead of 0, because `sips` crops the middle if both are 0. For a PNG file, add `-s format jpeg`.

Look at all photos, and then at all cards, in one picture:

```bash
cd custom/<folder>
ffmpeg -reinit_filter 0 -pattern_type glob -i '*/original.jpg' -vf "scale=600:400:force_original_aspect_ratio=decrease,pad=600:400:(ow-iw)/2:(oh-ih)/2,tile=3x2" -frames:v 1 -update 1 /tmp/photos.png
ffmpeg -reinit_filter 0 -pattern_type glob -i '*/card.jpg' -vf "scale=226:318,tile=5x1:padding=8" -frames:v 1 -update 1 /tmp/cards.png
```

With `scale=85:120`, the second one shows the cards as small as in the deck.

**Done when** all cards next to each other look like one set, and everyone is easy to recognise at 85 × 120 pixels, the size players see most.

## 3. Album art

- **Emblem:** the album's own title or sign, at the top right of every card. It is only about 52 pixels wide there, so put words below each other and make thin lines bolder. The panel cuts a circle out of the picture, so the corners are lost. In the lists of albums, the game turns it dark blue, so use only white: a dark rim around the letters swallows them there (**seen live**). [Borders](card-borders.md#rules) can help on pale photos.
- **Cover:** a wide photo with the eyes 30 to 40% below the top. It is also the background of the songs. There, the lanes cover a triangle from the top centre to the lower corners, and the score and the cards of the deck cover the top 20%, on the left and in the middle. A single face stays clear of the lanes if its middle is about a quarter of the width from the left or right edge. A crop from a tall group photo loses someone, so look for a wide one, or continue a plain background to the sides.
- **Album picture:** the official square cover. The panel takes its strongest colour for the list of songs, unless `album.json` names one.

Crop the cover like a card, then bring it to its size with `sips -z 1056 1920 cover.jpg`.

This makes an emblem from light letters on a dark picture:

```bash
ffmpeg -i emblem-original.jpg -f lavfi -i color=white:s=688x688 -filter_complex "
  [0]crop=<width>:<height>:<x>:<y>,scale=480:-2,
  format=gray,lutyuv=y='clip((val-150)*3,0,255)',dilation,dilation,
  pad=688:688:(ow-iw)/2:(oh-ih)/2:black[sign];
  [1][sign]alphamerge" -frames:v 1 -update 1 emblem.png
```

- `480` is how wide the sign gets. A square one of that size just fits into the circle, and a flat one can have 640.
- `150` is the darkest grey that still belongs to the letters. Each `dilation` makes them bolder. For dark letters on a light picture, put `negate,` before `lutyuv`.
- For two words below each other, replace the first line with one crop for each: `[0]split[a][b]; [a]crop=…,scale=480:-2[top]; [b]crop=…,scale=480:-2[bottom]; [top][bottom]vstack,`

Look at it on a card, at the size and place it has in the game:

```bash
ffmpeg -i ../<member>/card.jpg -i emblem.png -filter_complex "[0]scale=904:1272[card];[1]scale=208:208[sign];[card][sign]overlay=632:68" -frames:v 1 -update 1 /tmp/emblem-on-card.png
```

**Done when** the emblem can be read on that card when it is 226 pixels wide, and nobody is cut off on the cover.

## 4. Border

[card-borders.md](card-borders.md) explains how to draw one. In short: copy the `border` folder of an album that is close to your idea, change `border.html` and the `README.md` next to it, and look at it:

```bash
sslo album border <folder>
```

**Done when** it looks right at all five grades, on normal, prism and small cards, with a dark and a light photo, and there is no warning that it touches the edge of the picture.

## 5. Songs

At least one, because cards of an album without songs can be collected, but not played. Songs as you bought them are in `content/music`, which is not in git.

```bash
sslo song make "content/music/<album>/<song>.flac" <group>_<title>
```

This cuts a part of 60 to 95 seconds and makes three beatmaps. The beatmaps go to `custom/songs/<group>_<title>/` and into git, and the music to `content/songs/<group>_<title>/`, which git ignores. Next to the music is a page. Open it to hear the song with a click on every note. If something is wrong, run it again with an option:

| Option            | When                                                                                            |
| ----------------- | ----------------------------------------------------------------------------------------------- |
| `--bpm 90`        | The tempo is wrong                                                                              |
| `--beats 1`       | The bars begin on the wrong beat. `0.5` moves them by half a beat                               |
| `--skip 8`        | The intro is long. This leaves out the first 8 bars                                             |
| `--bars 44`       | The song should be longer or shorter. Otherwise it ends where a new section begins              |
| `--amount 1.2`    | It needs more notes, or fewer with `0.8`                                                        |
| `--swing eighths` | The off-beats come late, as in a shuffle. Also `sixteenths`. The command says so if it hears it |

- **It checks itself** whether the notes fit the music and whether the bars begin on the right beat, and says which option to try if not. [What the numbers mean](songs.md#do-the-notes-fit-the-music).
- **Check that the whole first chorus is in it.** The script does not know what a chorus is. It prints `start` and `end`, the seconds of the original it used, and many files have their lyrics in them (`ffprobe <file>`).
- **After `--skip`,** the song should begin where a new part of the music does. Check the end again as well, because it moves too.
- **If you cannot listen,** say so to the owner, and leave that part to them.
- Beatmaps can be corrected later, in the editor on the page of the song in the panel.

[songs.md](songs.md) has everything else about songs, and a table of the ones we have.

**Done when** the command has no complaints, the clicks are on the beat from start to end, and the whole chorus is in it.

## 6. Into the panel

Write `custom/<folder>/album.json`:

```json
{
  "name": "Version Up",
  "artists": ["Kim Lip", "JinSoul", "Choerry"],
  "theme": "Version Up",
  "songs": [
    {
      "files": "oec_air_force_one",
      "title": "Air Force One",
      "trackNumber": 2,
      "releasedOn": "2023-07-12",
      "genre": "Dance"
    }
  ]
}
```

- `name` is the album, and `theme` the set of cards. They are often the same. At most 30 characters each, and 60 for a song title.
- `artists` are in the order of the deck, spelled as in the panel. A single one makes a solo album.
- `colour`, such as `"#4d5e72"`, goes behind the songs in the list. Leave it out to get the strongest colour of the album picture. Solo songs of a member of a group mostly have the colour of the artist: pink `#d9478a` for HeeJin, red `#b8202f` for Kim Lip, blue `#1f4fae` for JinSoul, purple `#6f3f9c` for Choerry, green `#0a8857` for HaSeul. Albums of a soloist, such as Yves, have the colour of the picture.
- `files` is the folder in `custom/songs`. `genre` is one from the list `GENRES` in `packages/content/src/catalog.ts`.

Then stop the sandbox, because `sslo album add` starts a panel of its own, and two cannot run from the same folder. Its database stays. With its `export` line set:

```bash
sslo album add <folder> --publish
```

Afterwards, start the sandbox again for the next step.

- It says which database it writes to, which files are missing, and what is not ready yet.
- Run it again after every change. It updates what is there, except songs, because someone may have corrected their beatmaps in the panel. `--replace-songs` replaces those too.
- It does the same as clicking through the panel. [admin.md](admin.md) explains the pages, for example to change a single thing.

**Done when** it prints "Published".

## 7. Look at it in the game

This is the only real test. [emulator.md](emulator.md) shows how to start the game, make a player and get around. Look at these first, while the player has no cards of the album:

- [ ] **The list of songs:** album picture, colours, title and album.
- [ ] **The deck below the song:** grey cards with the right photos.

Then give the player the cards, restart the game, and use "Auto Equip":

```bash
sslo cards Tester "<theme>"
```

- [ ] **The deck again:** small cards with the border on their rim.
- [ ] **Each card in large:** the right name, the gold lettering of the theme above it, and the emblem at the top right. The [card book](emulator.md#4-find-your-way) shows all cards at all grades.
- [ ] **The song itself:** the background and the first notes. No face is hidden by the score or the cards.
- [ ] **All levels:** `sslo emulator play` [plays the chosen song](emulator.md#5-let-it-play-a-song). Every note can be hit, and the server accepts the result.

**Done when** you have a screenshot of each. Send them to the owner.

## 8. Into the seed

The [custom seed](server.md#the-seeds) is what every new database starts with. The album gets its fixed numbers there, which never change again. So only save it once the owner likes it.

```bash
sslo seed save                     # with the `export` line of the sandbox set
git diff --stat custom/seed        # only additions, unless you changed something that was there
cd apps/server && bun run test customSeed -u
```

- **The sandbox has to come from the seed as it is now,** made with `--seed custom`. If somebody saved another album meanwhile, the command refuses, because both albums would have the same numbers. Then make a new sandbox, run `sslo album add <folder> --publish` in it, and save that one. It takes a minute, and the order does not matter.
- **Only one album at a time.** Commit it before the next one is saved.
- **Nothing unfinished:** everything in the panel of the sandbox gets saved, so delete what you only tried out, or start with a new one.
- **`content/seed` gets the new pictures and music.** It is not in git. Other computers need a copy of it.
- **A song that was made again** gets there the same way: `sslo album add <folder> --replace-songs --publish` in a new sandbox, then `sslo seed save`. Its number stays. Music and beatmaps change together, and the panel counts the notes and the length again.
- **Beatmaps are saved as they are in the panel,** with all corrections, to `custom/seed/beatmaps`. Those in `custom/songs` stay as `sslo song make` wrote them.

## 9. Finish

1. Add a row for each set of pictures to [custom/README.md](../custom/README.md#where-the-photos-come-from): the page they come from, and what you changed.
2. Add the songs to the table in [songs.md](songs.md#the-songs-we-have).
3. Commit `custom/<folder>`, `custom/seed`, `custom/songs`, the test's `customSeed.test.ts.snap` and the documents. Files in `content` stay out of git.
4. Stop the sandbox, and delete it once nobody needs it.

**Onto the server somebody plays on** only when the owner asks. It has content already, so the seed does not reach it by itself. Open a new terminal without the `export` line, and run `sslo --prod album add <folder> --publish`. It prints the database it writes to. **Add albums there in the order they have in the seed,** which is that of their numbers in `custom/seed/groups.json`. Otherwise they get other numbers, and players could not move to a new database later.

## Other things you may want to add

| What                                 | How                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Another song for an album            | Step 5, add it to `album.json`, and run `sslo album add` again                                                                                                                                                                                                                                                      |
| A song that gets an album of its own | It keeps its number, because players have records for it. [How to move it](#a-song-that-moves-to-another-album)                                                                                                                                                                                                     |
| Another regular theme for an album   | In the panel: "Card edges", then "Themes". Upload the photos on the page of the theme                                                                                                                                                                                                                               |
| A limited theme                      | [With `sslo theme add`](#a-limited-theme). It is only sold on the days that it is on the schedule. That cannot be changed later                                                                                                                                                                                     |
| An event                             | [With `sslo event add`](#an-event), for one that gives cards of a limited theme. Other events are made in the panel                                                                                                                                                                                                 |
| A member the original game left out  | Add them to the album on its page under "Groups", then upload their card in one of its regular themes, and the photo for their grey card. Chuu's cards were made that way                                                                                                                                           |
| Another person                       | "Artists" first                                                                                                                                                                                                                                                                                                     |
| New lettering for a theme            | On its page. Regular themes get gold letters on their own. For limited ones, a design of your own is worth it: transparent, up to 596 × 88, with the letters at the right edge. The one below decks is best in white, because the game colours it dark blue there and leaves no light plate visible (**seen live**) |
| A wallpaper, profile pictures        | [In the panel, or with `sslo wallpaper add`](#a-wallpaper-or-profile-pictures)                                                                                                                                                                                                                                      |
| Something for the shop               | "Offers" in the panel sells wallpapers and profile pictures together. The price of a single wallpaper is on its own page                                                                                                                                                                                            |
| An artist pack                       | [In the panel](#an-artist-pack), with recordings and handwriting of the artist                                                                                                                                                                                                                                      |

**Vocal, Dance and Rhythm** are only for albums with one artist, never for a unit. They tell the three cards of the same person apart, because a deck needs three.

**A theme without all members** is allowed, but a new album only reaches players once each of its members has a card in a released regular theme.

## A limited theme

A second set of cards for an album, which is only sold on some days. `custom/artms_secret_santa` is an example. The folder has these files:

| File                        | What it is                                                                                              |
| --------------------------- | ------------------------------------------------------------------------------------------------------- |
| `<member>/card.jpg`         | The photo on the card, as for [an album](#2-photos). Portraits and grey cards stay those of the album   |
| `border/border.png`         | The [border](card-borders.md)                                                                           |
| `lettering/on-cards.png`    | The name of the theme on cards, 596 × 88 and transparent, with the letters at the right edge            |
| `lettering/below-decks.png` | The name below decks, 932 × 180, all white, because the game colours it dark blue there                 |
| `news/banner.png`           | Only with `hasBanner`: 330 × 120, or a multiple of it. The lobby shows its dots on the lowest 18 pixels |
| `theme.json`                | Its name, album, artists and days                                                                       |

```json
{
  "name": "Secret Santa",
  "album": "The Carol 3.0",
  "artists": ["HeeJin", "HaSeul", "Kim Lip", "JinSoul", "Choerry"],
  "days": { "first": "2026-12-25", "last": "2027-01-15" },
  "hasBanner": true
}
```

Stop the sandbox, and with its `export` line set:

```bash
sslo theme add <folder> --publish
```

- It makes the card edges and the theme, draws the packs for the shop from the cards, and puts the theme on the schedule. Its packs leave at midnight in Korea, after the last day.
- With `hasBanner`, a banner in the lobby opens the packs on the same days.
- Run it again after a change. **Other days with the same first one** move the sale. **With another first day,** it is one more sale, such as the one of the next year, and the old one stays on the schedule.
- The album has to be in the panel already.

## An event

An event that gives cards of a limited theme. Its files are next to those of the theme, in `event`. There are three kinds:

- **[Collecting](missions.md#collecting-events):** players collect something in songs and open boxes with it. `custom/yves_emotional_latency` is an example.
- **[Missions](missions.md#missions-of-an-event):** tabs with things to do. `custom/artms_burning_heart` is an example.
- **[Star passes](star-passes.md):** levels with rewards, for points from missions.

| File             | For         | What it is                                                                                                            |
| ---------------- | ----------- | --------------------------------------------------------------------------------------------------------------------- |
| `event.json`     | All         | Its kind, texts and times. `{period}` in a text becomes its dates. Without a Korean text, players see the English one |
| `banner.png`     | All         | In the list of events, 1136 × 260 with its name. The game cuts off about 60 pixels at the left and the right          |
| `item.png`       | Collecting  | What players collect, transparent and in any size. The panel makes it as small as the original ones                   |
| `background.png` | Collecting  | Behind the boxes, 1100 × 590. The boxes are in the middle, and the game puts a blue cross at the upper right          |
| `backdrop.png`   | Missions    | Behind everything, 1136 × 640                                                                                         |
| `tab.png`        | Missions    | Behind the missions of all tabs, 1136 × 1134                                                                          |
| `footer.png`     | Missions    | The best reward, 1136 × 260 and transparent. It is below the missions, and alone on the last page                     |
| `preview.png`    | Star passes | The best reward, next to the levels and in the shop. Transparent, about 190 × 201 or a multiple of it                 |

The game shows all of them but the item in exactly these sizes. Pages with photos or thin lines get rough edges if Chrome draws them that small, so draw them twice as large (`--force-device-scale-factor=2`) and scale the picture down. Without `--run-all-compositor-stages-before-draw`, Chrome sometimes leaves black corners in large pictures, or takes the picture before the photos are there. So look at each one before you commit it.

**What the game puts on top of them** (**seen live**):

- **`background.png`:** the title at a height of 25 to 60 pixels, and four lines of white text at 100 to 200, between 270 and 830 from the left. It has to be dark and calm there. The two boxes begin at 263 and reach from 154 to 945.
- **`backdrop.png`:** a black bar over the first 83 pixels. The missions cover all but about 60 pixels at each side. On the last page they are gone, and `footer.png` is at 80 to 310, so anything that belongs to the page has to be below that or beside its text.
- **`tab.png`:** the game presses it flat for tabs with few missions. Lines and stripes can take that, but bows or stars cannot. Its texts are white.

Stop the sandbox, and bring in the theme first:

```bash
sslo theme add <folder>
sslo event add <folder> --publish
```

- **The boxes** are those of the original events. Where those give limited cards or single A cards, these give cards of the theme.
- **Missions** only have a goal and a reward in `event.json`, with the names of songs, albums and themes. `apps/admin/scripts/add-event/event.ts` lists what there is. A `song` whose title is on two albums needs its `album` as well. Their titles, texts and buttons are the ones that the panel suggests.
- **A star pass** is described as `like` another one, by its name. It takes the prices, the points and all plain rewards from there, and `levels` has those that are different. The command refuses to leave a special reward of the other pass in it, such as cards of its theme. `daily` takes the place of the last mission of each weekday, and `weekly` has all missions of each week.
- It gets a banner in the lobby, which the panel draws from the one in the list of events.
- Run it again after a change. **Another end** moves it. **Another start** is one more run, in which players begin with nothing. A mission that says the same at the same place keeps what players have done.
- The panel has everything else, such as other prices for boxes. Running the command again undoes such changes.

## A song that moves to another album

Born Stunner was on Hyper-Ego first, and then got an album of its own as the single it was. `sslo album add` only looks for songs in the album it adds, so it would make a second one with a new number. Instead, in a sandbox:

1. Take the song out of the `album.json` of the old album.
2. Write the new `album.json` with `"songs": []` for now, and run `sslo album add <folder>`.
3. In the panel, open the old album under "Groups". Under "Songs", choose the new album for the song.
4. Put the song into the new `album.json`, and run `sslo album add <folder> --replace-songs --publish`. It finds the song now, and also changes its track number and date. **This replaces its music and beatmaps** with those from `custom/songs`, so check first that nobody corrected them in the panel: the files in `custom/seed/beatmaps` have to be the same.

**Done when** the song has the same number as before in `custom/seed/songs.json`, with the new album, and is there only once.

## A wallpaper, or profile pictures

Both belong to an album that is in the panel already, and need nothing but photos. For one or two, use the panel. [For many wallpapers](#many-wallpapers-at-once) there is a command.

| What             | Photo                                                                                                                                                                                                                                                           | Where                                                 |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| A wallpaper      | Square, 1024 × 1024 or more. The screen is wide, so the original ones have everything that matters in the middle half of the height, and often only blurred colours above and below. In the middle of the width is mostly a group of small photos or one person | "Wallpapers" > "New wallpaper"                        |
| Profile pictures | One square photo of the face for each member, 122 × 122 or more. The browser cuts a circle, so leave room around the hair                                                                                                                                       | "Profile pictures" > "New set", then choose the album |

1. Start a [sandbox](#1-sandbox) with `--seed custom`, and make them there. Without a price, a wallpaper is only a reward.
2. Publish. Rewards in "Events" and "Daily missions" already list them before that, and gifts only after.
3. Name them where players get them: in a level of a star pass, a mission, an offer or a gift. Levels of a star pass need a picture of their own for them, 190 × 201.
4. [Look at it in the game](#7-look-at-it-in-the-game): the wallpaper in the lobby and under "Lobby Wallpaper" in the shop, a picture under "My Info" > "Profile", in its album.
5. [Save the seed](#8-into-the-seed) once the owner likes it. New files are `custom/seed/wallpapers.json`, `profile_sets.json` and `profile_pictures.json`, and the pictures go to `content/seed`.

**What each screen shows of a wallpaper:** it always fills the width, from the middle of the picture (**seen live** at 20:9 and 4:3 in the emulator). Phones show 43 to 54% of the height, and an iPad 75%. The bar at the top covers another 4 to 5% of the picture. So faces belong between 33 and 70% of the height, and feet above 87% are on an iPad as well.

Keep the photos in `custom/<folder>/`, and add their source to [custom/README.md](../custom/README.md#where-the-photos-come-from).

**On the server somebody plays on,** make the same things in the same order in its panel, once the owner asks. `sslo album add` does not bring them there. Compare the numbers with the seed afterwards: the first wallpaper is 10,001, and the first set and picture are 50,001.

### Many wallpapers at once

`custom/lobby_wallpapers` has 30 of them, and five offers that sell a set for each album. Its `wallpapers.json` says for each what the window in the panel asks for:

```json
{
  "wallpapers": [
    {
      "picture": "and/chuu.jpg",
      "name": "[Free] Chuu Wallpaper",
      "album": "[&]",
      "access": { "kind": "free" }
    },
    {
      "picture": "burn/group.jpg",
      "name": "[BURN] ARTMS",
      "album": "BURN",
      "access": { "kind": "reward" }
    }
  ],
  "offers": [
    {
      "name": { "english": "BURN Wallpapers", "korean": null },
      "text": { "english": "A wallpaper of ARTMS for your lobby.", "korean": null },
      "price": { "currency": "rhythm_point", "amount": 5000 },
      "startsAt": "2026-12-25T00:00",
      "endsAt": "2028-01-01T00:00",
      "wallpapers": ["[BURN] ARTMS"]
    }
  ]
}
```

- **A wallpaper that is only in an offer** is a `reward`. One with `"kind": "sale"` has a price of its own, and `free` cannot be taken back once it is published.
- **An offer** holds up to 10, and the shop shows the first one of its list, under "Lobby Wallpaper" > "Wallpaper Sets". Times are Korean.
- **The order is that of the numbers,** so add new ones at the end, or in another folder.

Stop the sandbox, because the command starts a panel of its own. With the `export` line set:

```bash
sslo wallpaper add lobby_wallpapers --publish
```

Run it again after a change. It finds everything by its name, so nothing is there twice. The server somebody plays on gets the same with `sslo --prod wallpaper add`, once its owner asks.

## A surprise

What is published is in the game at once, also if its event or its days on the schedule are months away. **Seen live** with a star pass and a limited theme for May, the evening before:

| What                  | Where players see it before                                                     |
| --------------------- | ------------------------------------------------------------------------------- |
| A limited theme       | In the card book, grey, with its sign. The game does not ask for a date there   |
| A wallpaper as reward | In the shop under "Event Wallpaper", with the name and the dates of its event   |
| Profile pictures      | In their album, dark and with a lock                                            |
| The event itself      | Nowhere. Its banner, its button and the packs of the theme come when they start |

So publish it shortly before, if it should be a surprise. A database made from the seed has everything from the first day.

## An artist pack

**Only with material of the artist,** which the project's owner has to supply. Never imitate a voice or handwriting. Chuu has no pack for that reason: the original game never made one.

A pack needs handwriting, a voice, or both, and two pictures for the shop in any case:

| Picture                                     | Size      | What to know                                                                                                     |
| ------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------- |
| In the list of the shop                     | 236 × 236 | A portrait. The browser crops it, and the shop only shows the middle of its height                               |
| In the window about the pack                | 474 × 424 | The original ones have the artist on the right, and the name with a sign for each part on the left. Add your own |
| Buttons "Ready", "Start" and "Music Select" | 330 × 72  | All three, as letters on transparent. The original ones are thin and dark blue. The game draws the button behind |

**Clips** are files in Ogg Vorbis, stereo, with 44.1 kHz. The original ones have 1.2 to 6 seconds, and the panel takes up to 15. Each file has the name of its clip, such as `ready.ogg`, and all can be picked at once. This makes one from any recording:

```bash
ffmpeg -i recording.m4a -ac 2 -ar 44100 -c:a pcm_f32le -map_metadata -1 ready.wav
sndfile-convert -vorbis ready.wav ready.ogg
```

Every clip is optional. The game is silent where one is missing. When each is played was **seen live** on 2026-12-25, with a pack of tones in the place of a voice:

| Clip                                                       | When                                                        |
| ---------------------------------------------------------- | ----------------------------------------------------------- |
| `preview`                                                  | The button to listen in the shop. Silence, if there is none |
| `ready`                                                    | "Ready" in the lobby                                        |
| `start`                                                    | "Start" when a song is chosen                               |
| `ingame`                                                   | A song begins                                               |
| `miss`                                                     | A miss ends a combo, once the rave bonus has begun          |
| `ultrarave`                                                | Ultra Rave begins                                           |
| `clear`, `gameover`                                        | The result of a song, and when the life runs out            |
| `retry`                                                    | A song is started again                                     |
| `powerUp`, `upgrade`                                       | A power up or an upgrade of a card works                    |
| `attendance`                                               | The attendance window opens                                 |
| `missionClear`                                             | The missions open, and "Weekly Mission Clear" can be taken  |
| `shop`                                                     | The shop opens                                              |
| `exit`                                                     | The game asks whether to quit                               |
| `challClear`, `challFailed`, `challGameover`, `challRetry` | Never. They are for challenges, which our server never has  |

Make it under "Artist packs" in the panel, and save the seed as for a wallpaper. The clips go to `content/seed` as well, so they stay out of git.

## Where players see each picture

| Picture                 | Size in the game | Where                                                                                      | Table       |
| ----------------------- | ---------------- | ------------------------------------------------------------------------------------------ | ----------- |
| Card                    | 226 × 318        | In large, and as 85 × 120 in lists                                                         | `cdd`       |
| Grey card               | As cards         | For a card the player does not own. One for each member and album, without a prism one     | `atd`       |
| Lettering of a theme    | 149 × 22         | On cards, above the name of the artist                                                     | `tmd`       |
|                         | 233 × 45         | Below decks and in the card book. White, because the game colours it dark blue below decks | `tmd`       |
| Emblem                  | 86 × 86          | At the top right of cards, about 52 pixels wide there, and at the top left of grey ones    | `grd`       |
| Cover                   | 480 × 264        | In the card book                                                                           | `grd`       |
| Portrait                | 122 × 122        | Profiles of the artists                                                                    | `atd`       |
| Album picture           | 256 × 256        | In the list of songs, while loading, and with results. Shared by all songs of the album    | `msd.album` |
| Background of the songs | 1024 × 1024      | Behind the notes. The panel makes it from the cover, with its blurred colours around it    | `msd.image` |
| Wallpaper               | 1024 × 1024      | Behind the lobby and on profiles                                                           | `lbg`       |
|                         | 226 × 226        | In the shop                                                                                | `lbg`       |
| Profile picture         | 122 × 122        | On profiles and in rankings, as a circle                                                   | `prd`       |
| Offer                   | 230 × 200        | In the shop                                                                                | `rcs`       |

[asset-tables.md](asset-tables.md) describes the tables.

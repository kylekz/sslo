# Songs and beatmaps

What a song needs, how the original ones are made, and what we know about ours. [new-content.md](new-content.md#5-songs) has the steps for making one, and [charts.md](charts.md) the file format of beatmaps.

The facts come from the 3.12.4 client's code and from measuring the 97 songs in `work`.

## What a song is made of

One row in the table `msd`, five files (audio, preview and three charts), two pictures and some texts. The panel and the server make all of it, so you only need this to change how that works. The five songs of the fan build are made the same way as the originals, so nothing in the app has to change.

| Column                                                       | Allowed                                     | What the game does with it                                                                                                                                                                                                                                             |
| ------------------------------------------------------------ | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `code`                                                       | 1 to 32,767                                 | Identifies the song, and names its files in the cache                                                                                                                                                                                                                  |
| `groupData`                                                  | A group                                     | Whose cards play it. A song without a visible group is not listed                                                                                                                                                                                                      |
| `artistCode`                                                 | `"[24001,24002]"`                           | Members of the group, for the birthday bonus                                                                                                                                                                                                                           |
| `localeName`, `localeDisplayGroupName`, `albumName`          | Numbers of texts in `lcd`                   | Title, artist and album. Originals add [Verse 1] to the title                                                                                                                                                                                                          |
| `trackNumber`, `releaseDate`                                 | Number, milliseconds                        | Song details. The release day also gives a yearly bonus                                                                                                                                                                                                                |
| `musicType`                                                  | `"0"`, or several as `"3,4"`                | Genres, by their place in `GENRES` in `packages/content/src/catalog.ts`. Never empty                                                                                                                                                                                   |
| `sound`, `previewSound`, `seqEasy`, `seqNormal`, `seqHard`   | Addresses that end in `?v=<number>`         | A file is only downloaded again when the number changes                                                                                                                                                                                                                |
| `album`, `image`                                             | Addresses, as above                         | [Pictures](new-content.md#3-album-art)                                                                                                                                                                                                                                 |
| `albumBgColor`, `albumFontColor`                             | `0x1c3f43FF`                                | Colours in the list. Anything else stops the game while it loads                                                                                                                                                                                                       |
| `easyPatternCount`, `normalPatternCount`, `hardPatternCount` | Up to 32,767                                | Must be the exact number of notes, because our server checks results with them                                                                                                                                                                                         |
| `twoStarMaxMiss`, `threeStarMaxMiss`, `oneStarMaxMiss`       | 5, 0 and 100 in all songs                   | Missed notes in percent that still earn the stars                                                                                                                                                                                                                      |
| `isMultiTempo`                                               | true if the chart has several tempos        | Without it, the game scrolls with the first tempo                                                                                                                                                                                                                      |
| `cardRotation`                                               | 2 for groups, 4 for solo songs, 5 for ARTMS | After how many bars the next cards come up. 0 means 4 (**unconfirmed**)                                                                                                                                                                                                |
| `orderIndex`                                                 | Whole number                                | Place in the list, which the game calls "Date of update". Ours are below 0, with the newest first. An original song with a recording of ours, such as Blue Blood, is right after the first new song of its album (**seen live**), and keeps its place if there is none |
| `secondOrderIndex`                                           | Whole number                                | Place when sorted by difficulty. Harder songs have higher numbers                                                                                                                                                                                                      |
| `myrecordQualifyingScore`, `worldrecordQualifyingScore`      | 3,000,000 and 3,500,000 in all songs        | Scores that count for records                                                                                                                                                                                                                                          |
| `isHidden`, `isLocked`, `displayStartAt`, `priorMusic`       | false, false, null, null in all songs       | [Which songs show](song-loop.md#which-songs-show)                                                                                                                                                                                                                      |
| `analyticsData`                                              | Text                                        | Not shown                                                                                                                                                                                                                                                              |

The server also needs the length in seconds (`song_lengths.json`), to refuse results that arrive too early. The game itself reads it from the chart.

**The fan build's songs** (22001, 23001, 23002, 24001 and 24002) have the same columns. What differs: ARTMS has `cardRotation` 5 and a small wide picture as background, several songs share a number in `orderIndex`, the release dates are copied from other songs, and the note counts were wrong until `build_assets.py` counted them.

## Audio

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

### Your own copy of a song

The music of our songs is not in git, but `song.json` in `custom/songs/<name>` says which part of the full song its beatmaps are for. `sslo song cut <name> <file>` cuts that part out of any copy, and makes the preview as well. The [README](../README.md#our-albums-with-your-music) has the steps.

- **Any format works** that `ffmpeg` can read. An MP3 and an M4A made from the same FLAC gave exactly the same start.
- **It has to be the same recording,** from the same start. A copy without its first quarter of a second no longer fitted. `sslo song fit <name>` notices that, and also a different song.
- **The result is never the same file twice,** so it cannot take the place of the one that the custom seed refers to. It gets into a database with `sslo album add`.

## Can we write charts the game accepts?

Yes: it played [all of ours](#tried-in-the-game). [charts.md](charts.md) describes the format, and `sslo song check` proves that we understand it. It takes only the tempo and the notes of each chart, works out everything else again, and compares the bytes:

- **262 of 291 charts are identical.** This includes the rounding of the original editor.
- **23 differ in one number,** the count of beats, which is 0 in the original and which the game does not use.
- **6 differ because another program wrote them,** the ones for ARTMS from the fan build.
- A chart with one changed note reads back as intended. A second reader, which was written separately, also read our new charts.

## How the original charts are made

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
- **In swung songs, off-beat notes come late too.** In "365" and "Valentine Girl", the eighths are on thirds of a beat, mostly at tick 170 of 256. In "favOriTe", "WoW" and "D-1", the sixteenths are late, at ticks 85 and 213.
- Rhythms repeat from bar to bar, but lanes hardly ever do.
- Never more than two notes at once.

## The code

`packages/beatmaps` finds the beat, chooses the part, places the notes and writes the files. The scripts and the panel share it, because no part of it only runs on a server:

- `beats.ts` finds the tempo and the bars, and `part.ts` chooses which part of the song is played.
- `features.ts`, `network.ts` and `generate.ts` place the notes. `style.ts` has the habits of the original charts.
- `chart.ts` and `seq.ts` check charts and write them for the game.
- `fit.ts` and `first-beat.ts` [check](#do-the-notes-fit-the-music) finished songs. They listen with `pitches.ts` and not with `audio.ts`, which places the notes, because the same ears would repeat its mistakes.
- `edit.ts` holds what the editor can do with notes. The editor is `apps/admin/src/components/beatmap-editor.tsx`.
- `sslo song learn` learns from the original songs again and writes `packages/beatmaps/src/model.json`. It holds weights and statistics, and no charts.

We generate a first version and correct it by hand, because existing editors, such as the one for osu!mania, have no holds that slide between lanes, and most long notes in normal and hard are such holds.

## How good are generated ones?

The generator learned from 88 original songs. To test it fairly, it made charts for songs it had not learned from, and we compared them with the original ones (`sslo song learn --trial`):

|                                               | Easy        | Normal      | Hard        |
| --------------------------------------------- | ----------- | ----------- | ----------- |
| Our notes that are where the original has one | 61%         | 65%         | 74%         |
| By chance                                     | 17%         | 27%         | 37%         |
| Notes, ours and original                      | 161 and 168 | 305 and 311 | 500 and 552 |
| Faults that the game could not play           | 0           | 0           | 0           |

- Two people would not make the same chart either, so 100% is not the goal. More training did not improve it.
- **Tempo:** exact in 88 of 91 songs, and half or double in the other 3. The beat was right in all 91, usually within 12 ms. The first beat of the bar was right in 81. In our own songs it was two beats off whenever it was wrong. Times in the lyrics help to find out, because many lines start with a bar.
- **Songs that change their tempo** are not supported. The file format and `seq.ts` can do it.
- **Easy** follows all the rules of the originals, because they are simple. **Hard** is simpler than the originals: it has no other notes during a long hold, which a third of the original ones have.
- These numbers do not say whether a chart is fun. Somebody has to listen and play.

## Do the notes fit the music?

`sslo song make` checks each new song, and `sslo song fit` the ones we have. Name some of them, or none for all:

```bash
sslo song fit artms_goddess
```

**The notes** fit if something starts where they are: a drum, or a new note of a voice or an instrument. The score is how often a sixteenth with a note is louder than one without. By chance it is 0.5.

|                             | Easy | Normal | Hard |
| --------------------------- | ---- | ------ | ---- |
| Half of the original songs  | 0.82 | 0.83   | 0.87 |
| Nine of ten are better than | 0.74 | 0.74   | 0.80 |
| The same, a sixteenth late  | 0.30 | 0.31   | 0.31 |
| Half of our songs           | 0.89 | 0.92   | 0.93 |

**The bars** begin where chords, bass notes and whole sections change. This is right in 82 of 88 original songs, and the command only speaks up when it is surer than it was in any of the other 6. So it can miss a song, but seldom blames one that is right.

- **A high score is not a better beatmap.** Ours are higher than the original ones because the generator puts notes on sounds. A person also leaves sounds out on purpose.
- **It also hears swing.** Then the off-beats come late, as in a shuffle, and notes on quarters of a beat are never quite right. `--swing eighths` and `--swing sixteenths` put them where they are heard, on the same ticks as the original studio. The command says which one it needs. The editor in the panel has a grid for both, and chooses it by itself for such a song.
- **Three of our songs still lack it:** Ring of Chaos, Lucid and Verified Beauty have late sixteenths, and were made before the command could hear them.
- **It can be wrong about the first beat** after all. It names another beat for TTYL, Girls' Night and Study, but drums, cymbals and the starts of the sections say otherwise.
- **It only looks for whole beats.** If bars begin some sixteenths off, it can name the wrong number, as in Pixel Memory. Then try parts of a beat, such as `--beats 0.25`.
- **It does not check** lanes, how long holds are, whether the chorus is complete, or whether a beatmap is fun.
- `sslo song fit --originals` measures the original songs again, which takes 40 seconds. The limits are in `packages/toolkit/songs/fit.ts`.

## Publishing and taking back

- A song comes with the next publication once its group is live and has a picture of the album.
- **Published songs are never removed,** because players have records and favourites for them. "Hide in the game" takes one out of the list, and their records stay.
- **A better beatmap** is a new file with a new address. Players get it when they open the game the next time. Until then, their results count with the beatmap they have.
- **Going back** means uploading the earlier files again. They are still in the database, but the panel has no list of them yet.
- A new song can be the song of the day from the next day on.

## How it works

- `song_details` holds what the panel knows about a song, and `song_files` the audio and charts. Songs without a row there are as in the game's files.
- `catalogTables.ts` adds the rows to `msd`. New songs have numbers from 30,001 on, and texts from 430,000,000 on.
- `LiveContent.knownSongs` are the songs in the publication the player logged in with. The server takes note counts and lengths from there. The league shows −1 for songs that a player's game does not know, because its screen hangs otherwise.

**Known gap:** the game says that the download of a new song has 0 MB, because `AssetURLData` does not list it. It only shows that number.

## The songs we have

| Song                             | Album                       | Track | Released   | BPM  | Length | Easy | Normal | Hard | Remarks                                                                                                                                                                                                                                                                     |
| -------------------------------- | --------------------------- | ----- | ---------- | ---- | ------ | ---- | ------ | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hitchhiker's Guide to the Galaxy | DALL                        | 4     | 2024-05-31 | 150  | 1:40   | 203  | 392    | 652  |                                                                                                                                                                                                                                                                             |
| Birth                            | Birth                       | 11    | 2024-05-31 | 85   | 1:31   | 131  | 257    | 409  | Without the first 8 bars, and with `--amount 1.2`                                                                                                                                                                                                                           |
| Virtual Angel                    | DALL                        | 2     | 2024-05-31 | 166  | 1:42   | 202  | 403    | 703  | Replaces the fan-made charts                                                                                                                                                                                                                                                |
| Icarus                           | Club Icarus                 | 2     | 2025-06-13 | 104  | 1:25   | 127  | 263    | 420  |                                                                                                                                                                                                                                                                             |
| Goddess                          | Club Icarus                 | 4     | 2025-06-13 | 175  | 1:27   | 165  | 349    | 616  |                                                                                                                                                                                                                                                                             |
| BURN                             | BURN                        | 2     | 2025-04-04 | 108  | 1:40   | 165  | 309    | 522  |                                                                                                                                                                                                                                                                             |
| Blue Blood                       | Hyper-Ego                   | 3     | 2026-08-07 | 177  | 1:17   | 147  | 283    | 465  | Replaces the fan-made charts and their music, the demo. Made with `--beats 2`                                                                                                                                                                                               |
| Pixel Memory                     | Hyper-Ego                   | 6     | 2026-08-07 | 90   | 1:27   | 115  | 240    | 390  | Made with `--beats 0.25`. Fits less than the others after 20 seconds                                                                                                                                                                                                        |
| Air Force One                    | Version Up                  | 2     | 2023-07-12 | 138  | 1:27   | 173  | 327    | 565  |                                                                                                                                                                                                                                                                             |
| Algorithm                        | K                           | 2     | 2023-10-31 | 115  | 1:18   | 139  | 267    | 436  |                                                                                                                                                                                                                                                                             |
| sAvioR                           | sAvioR                      | 1     | 2025-11-13 | 100  | 1:57   | 183  | 355    | 594  | With its whole intro, so it is longer than most                                                                                                                                                                                                                             |
| Can You Entertain?               | Can You Entertain?          | 1     | 2025-10-16 | 118  | 1:16   | 132  | 249    | 399  |                                                                                                                                                                                                                                                                             |
| Ring of Chaos                    | Ring of Chaos               | 1     | 2025-10-23 | 109  | 1:39   | 173  | 321    | 518  |                                                                                                                                                                                                                                                                             |
| Pressure                         | Pressure                    | 1     | 2025-10-30 | 144  | 1:44   | 215  | 422    | 689  |                                                                                                                                                                                                                                                                             |
| Icarus (Artronic Waves Remix)    | Club Icarus Remix           | 1     | 2025-08-13 | 126  | 1:28   | 171  | 320    | 524  | Without the first 24 bars, because the first chorus only ends after two minutes                                                                                                                                                                                             |
| Icarus (G-high Remix)            | Club Icarus Remix           | 2     | 2025-08-13 | 108  | 1:24   | 143  | 269    | 443  | Made with `--beats 2`                                                                                                                                                                                                                                                       |
| Icarus (EL CAPITXN Remix)        | Club Icarus Remix           | 3     | 2025-08-13 | 130  | 1:47   | 175  | 327    | 561  | The chorus is an instrumental part at the end                                                                                                                                                                                                                               |
| Blue Blood (DEMO Ver.)           | Blue Blood (DEMO Ver.)      | 1     | 2026-10-22 | 177  | 1:15   | 145  | 290    | 482  | Our own cut and beatmaps, nothing from the fan build. The tempo has to be given, because half of it is found                                                                                                                                                                |
| Love Poison                      | Love Poison                 | 1     | 2025-09-18 | 150  | 1:29   | 182  | 312    | 509  | Made with `--beats 2`                                                                                                                                                                                                                                                       |
| Afterglow                        | Afterglow                   | 1     | 2026-09-08 | 130  | 1:14   | 144  | 276    | 439  |                                                                                                                                                                                                                                                                             |
| Fragile Eyes                     | Fragile Eyes                | 1     | 2024-12-09 | 148  | 1:22   | 168  | 321    | 515  |                                                                                                                                                                                                                                                                             |
| Plastic Candy                    | Plastic Candy               | 1     | 2023-10-26 | 158  | 1:27   | 171  | 367    | 606  | Without the first 10 bars, which have no steady beat. Made with `--beats 2`                                                                                                                                                                                                 |
| Algorithm (Eng Rock Ver.)        | Algorithm (Eng Ver.)        | 2     | 2024-09-23 | 115  | 1:37   | 174  | 319    | 552  |                                                                                                                                                                                                                                                                             |
| url                              | DALL                        | 1     | 2024-05-31 | 108  | 1:09   | 103  | 213    | 313  | The whole track                                                                                                                                                                                                                                                             |
| Sparkle                          | DALL                        | 3     | 2024-05-31 | 124  | 1:13   | 133  | 264    | 444  | Made with `--beats 1`                                                                                                                                                                                                                                                       |
| Flower Rhythm                    | DALL                        | 5     | 2024-05-31 | 142  | 1:19   | 155  | 303    | 489  |                                                                                                                                                                                                                                                                             |
| Candy Crush                      | DALL                        | 6     | 2024-05-31 | 95   | 1:42   | 145  | 286    | 476  |                                                                                                                                                                                                                                                                             |
| Air                              | DALL                        | 7     | 2024-05-31 | 108  | 1:31   | 151  | 304    | 499  |                                                                                                                                                                                                                                                                             |
| Unf/Air                          | DALL                        | 8     | 2024-05-31 | 122  | 1:14   | 129  | 247    | 391  |                                                                                                                                                                                                                                                                             |
| Distress                         | DALL                        | 9     | 2024-05-31 | 156  | 1:25   | 173  | 325    | 524  |                                                                                                                                                                                                                                                                             |
| Butterfly Effect                 | DALL                        | 10    | 2024-05-31 | 110  | 1:40   | 156  | 312    | 512  | With the instrumental part after the chorus                                                                                                                                                                                                                                 |
| Club for the Broken              | Club Icarus                 | 1     | 2025-06-13 | 134  | 1:09   | 98   | 194    | 304  | The whole track                                                                                                                                                                                                                                                             |
| Obsessed                         | Club Icarus                 | 3     | 2025-06-13 | 141  | 1:33   | 188  | 360    | 608  |                                                                                                                                                                                                                                                                             |
| Verified Beauty                  | Club Icarus                 | 5     | 2025-06-13 | 117  | 1:17   | 143  | 276    | 438  |                                                                                                                                                                                                                                                                             |
| From Wings To Soul               | Hyper-Ego                   | 1     | 2026-08-07 | 94   | 1:13   | 103  | 185    | 303  | The whole track                                                                                                                                                                                                                                                             |
| Born Stunner                     | Born Stunner                | 1     | 2026-07-24 | 130  | 1:14   | 145  | 277    | 452  | The single came out before Hyper-Ego, with the same recording                                                                                                                                                                                                               |
| Icarus Gang                      | Hyper-Ego                   | 4     | 2026-08-07 | 142  | 1:25   | 174  | 352    | 557  |                                                                                                                                                                                                                                                                             |
| Hyper Crush                      | Hyper-Ego                   | 5     | 2026-08-07 | 93   | 1:14   | 107  | 220    | 333  |                                                                                                                                                                                                                                                                             |
| Did You Wait?                    | Version Up                  | 1     | 2023-07-12 | 138  | 1:13   | 130  | 238    | 387  | The whole track. It has no drums for the first 22 seconds                                                                                                                                                                                                                   |
| Je Ne Sais Quoi                  | Version Up                  | 3     | 2023-07-12 | 115  | 1:35   | 153  | 294    | 482  |                                                                                                                                                                                                                                                                             |
| Lucid                            | Version Up                  | 4     | 2023-07-12 | 92   | 1:56   | 178  | 339    | 505  | With its whole intro, so it is longer than most                                                                                                                                                                                                                             |
| Love Me Like                     | Version Up                  | 5     | 2023-07-12 | 114  | 1:36   | 169  | 324    | 500  |                                                                                                                                                                                                                                                                             |
| My Secret Playlist               | Version Up                  | 6     | 2023-07-12 | 132  | 1:13   | 145  | 265    | 426  |                                                                                                                                                                                                                                                                             |
| Kehwa                            | K                           | 1     | 2023-10-31 | 142  | 1:17   | 146  | 266    | 430  | The whole track                                                                                                                                                                                                                                                             |
| Sad Girls Club                   | K                           | 3     | 2023-10-31 | 94   | 1:41   | 135  | 268    | 438  | Made with `--beats 2`                                                                                                                                                                                                                                                       |
| Video Game                       | K                           | 4     | 2023-10-31 | 150  | 1:27   | 176  | 353    | 576  |                                                                                                                                                                                                                                                                             |
| Nokia                            | K                           | 5     | 2023-10-31 | 86   | 1:20   | 99   | 218    | 332  | The first chorus already comes after 20 seconds                                                                                                                                                                                                                             |
| Addiction                        | K                           | 6     | 2023-10-31 | 105  | 1:15   | 126  | 241    | 379  |                                                                                                                                                                                                                                                                             |
| The Carol 3.0                    | The Carol 3.0               | 1     | 2023-12-01 | 145  | 1:35   | 159  | 286    | 472  | Made with `--swing eighths --beats 3 --skip 13 --bars 51`. Corrected by hand: it opens with the last line of the slow start, which has no steady beat, so four holds follow the singing there, and the build-up has no notes while it is silent. Making it again loses that |
| Sweet Crazy Love (Eng Ver.)      | Sweet Crazy Love (Eng Ver.) | 1     | 2023-11-24 | 112  | 1:31   | 149  | 288    | 478  |                                                                                                                                                                                                                                                                             |
| Sensitive                        | Loossemble                  | 2     | 2023-09-15 | 118  | 1:12   | 131  | 247    | 399  |                                                                                                                                                                                                                                                                             |
| Real world                       | Loossemble                  | 3     | 2023-09-15 | 87.5 | 1:29   | 109  | 240    | 361  |                                                                                                                                                                                                                                                                             |
| Colouring                        | Loossemble                  | 4     | 2023-09-15 | 125  | 1:27   | 162  | 288    | 463  |                                                                                                                                                                                                                                                                             |
| Newtopia                         | Loossemble                  | 5     | 2023-09-15 | 130  | 1:10   | 139  | 270    | 440  |                                                                                                                                                                                                                                                                             |
| Strawberry soda                  | Loossemble                  | 6     | 2023-09-15 | 118  | 1:24   | 158  | 299    | 483  |                                                                                                                                                                                                                                                                             |
| Day by day                       | Loossemble                  | 7     | 2023-09-15 | 154  | 1:26   | 169  | 321    | 549  |                                                                                                                                                                                                                                                                             |
| Girls' Night                     | One of a Kind               | 2     | 2024-04-15 | 117  | 1:33   | 164  | 323    | 529  | The recording has a beat too few or too many before the chorus. The bars are right from there on                                                                                                                                                                            |
| Moonlight                        | One of a Kind               | 3     | 2024-04-15 | 107  | 1:32   | 145  | 294    | 458  |                                                                                                                                                                                                                                                                             |
| Boomerang                        | One of a Kind               | 4     | 2024-04-15 | 101  | 1:28   | 128  | 269    | 414  |                                                                                                                                                                                                                                                                             |
| He Said I Said                   | One of a Kind               | 5     | 2024-04-15 | 113  | 1:24   | 155  | 294    | 492  | Ends after half of the second verse, because the first chorus ends after 55 seconds                                                                                                                                                                                         |
| Truman Show                      | One of a Kind               | 6     | 2024-04-15 | 154  | 1:16   | 151  | 301    | 490  |                                                                                                                                                                                                                                                                             |
| Starlight                        | One of a Kind               | 7     | 2024-04-15 | 90   | 1:21   | 116  | 245    | 343  | Fits less than the others                                                                                                                                                                                                                                                   |
| FANATICISM                       | TTYL                        | 1     | 2024-09-02 | 144  | 1:31   | 174  | 335    | 566  | The whole track. Made with `--beats 3`                                                                                                                                                                                                                                      |
| TTYL                             | TTYL                        | 2     | 2024-09-02 | 144  | 1:24   | 168  | 322    | 529  | Made with `--beats 1`, because the drums and cymbals of each section come in there                                                                                                                                                                                          |
| Cotton Candy                     | TTYL                        | 3     | 2024-09-02 | 108  | 1:31   | 146  | 289    | 448  | Made with `--swing sixteenths`                                                                                                                                                                                                                                              |
| Confessions                      | TTYL                        | 4     | 2024-09-02 | 108  | 1:24   | 137  | 275    | 439  | Made with `--swing sixteenths`                                                                                                                                                                                                                                              |
| Hocus Pocus                      | TTYL                        | 5     | 2024-09-02 | 104  | 1:25   | 139  | 275    | 423  | Made with `--swing sixteenths`                                                                                                                                                                                                                                              |
| Secret Diary                     | TTYL                        | 6     | 2024-09-02 | 132  | 1:24   | 154  | 288    | 449  | Made with `--beats 3`                                                                                                                                                                                                                                                       |
| DIORAMA                          | LOOP                        | 1     | 2024-05-29 | 174  | 1:39   | 208  | 390    | 609  | Begins with the chorus, and ends after it returns                                                                                                                                                                                                                           |
| LOOP                             | LOOP                        | 2     | 2024-05-29 | 128  | 1:19   | 146  | 262    | 426  | Made with `--beats 1`                                                                                                                                                                                                                                                       |
| Afterglow                        | LOOP                        | 3     | 2024-05-29 | 90.5 | 1:24   | 103  | 228    | 342  | HaSeul has a song with this name too                                                                                                                                                                                                                                        |
| Goldfish                         | LOOP                        | 4     | 2024-05-29 | 140  | 1:47   | 185  | 346    | 507  | Made with `--swing eighths`. The first chorus only ends after 96 seconds                                                                                                                                                                                                    |
| Viola                            | I Did                       | 1     | 2024-11-14 | 111  | 1:31   | 149  | 267    | 450  |                                                                                                                                                                                                                                                                             |
| Hashtag                          | I Did                       | 2     | 2024-11-14 | 97   | 1:11   | 96   | 192    | 322  |                                                                                                                                                                                                                                                                             |
| Gone Girl                        | I Did                       | 3     | 2024-11-14 | 90   | 1:29   | 116  | 231    | 357  |                                                                                                                                                                                                                                                                             |
| Tik Tok                          | I Did                       | 4     | 2024-11-14 | 138  | 1:37   | 167  | 276    | 449  | Made with `--swing eighths --beats 2`. Begins with the chorus, and ends after it returns                                                                                                                                                                                    |
| DIM                              | I Did                       | 5     | 2024-11-14 | 129  | 2:03   | 233  | 418    | 660  | Begins with the chorus, and ends after it returns, so it is longer than most                                                                                                                                                                                                |
| White cat                        | Soft Error                  | 1     | 2025-08-07 | 116  | 1:22   | 131  | 242    | 395  |                                                                                                                                                                                                                                                                             |
| Soap                             | Soft Error                  | 2     | 2025-08-07 | 135  | 1:11   | 136  | 243    | 412  |                                                                                                                                                                                                                                                                             |
| Aibo                             | Soft Error                  | 3     | 2025-08-07 | 140  | 1:09   | 132  | 252    | 428  |                                                                                                                                                                                                                                                                             |
| Do you feel it like i touch      | Soft Error                  | 4     | 2025-08-07 | 94.5 | 1:30   | 102  | 210    | 320  | Made with `--bpm 94.5`. It gets slower after 104 seconds, long after our part                                                                                                                                                                                               |
| Study                            | Soft Error                  | 5     | 2025-08-07 | 140  | 1:39   | 179  | 324    | 533  | Quieter than the others, because its drums are much louder than the rest                                                                                                                                                                                                    |
| mom                              | Soft Error                  | 6     | 2025-08-07 | 160  | 1:39   | 212  | 378    | 600  |                                                                                                                                                                                                                                                                             |
| It                               | NAIL                        | 1     | 2026-04-17 | 140  | 1:20   | 150  | 290    | 448  |                                                                                                                                                                                                                                                                             |
| HALO                             | NAIL                        | 2     | 2026-04-17 | 123  | 1:37   | 169  | 343    | 540  | Without the first 4 bars, because it builds up slowly                                                                                                                                                                                                                       |
| NAIL                             | NAIL                        | 3     | 2026-04-17 | 89   | 1:30   | 108  | 222    | 373  |                                                                                                                                                                                                                                                                             |
| Break it                         | NAIL                        | 4     | 2026-04-17 | 150  | 1:42   | 205  | 377    | 650  | With the instrumental part after the chorus                                                                                                                                                                                                                                 |
| birth                            | NAIL                        | 5     | 2026-04-17 | 100  | 1:19   | 83   | 180    | 299  | ARTMS has a song with this name too                                                                                                                                                                                                                                         |
| Too Much                         | Cute & Anxiety              | 1     | 2026-11-20 | 146  | 1:36   | 175  | 316    | 532  | Made with `--swing eighths`                                                                                                                                                                                                                                                 |
| Polaroid                         | Cute & Anxiety              | 2     | 2026-11-20 | 96   | 1:41   | 138  | 291    | 437  | With the second chorus, because the first ends after 45 seconds                                                                                                                                                                                                             |
| Hysteric                         | Cute & Anxiety              | 3     | 2026-11-20 | 110  | 1:12   | 122  | 211    | 366  |                                                                                                                                                                                                                                                                             |
| Bat                              | Cute & Anxiety              | 4     | 2026-11-20 | 90   | 1:21   | 96   | 198    | 321  |                                                                                                                                                                                                                                                                             |
| Adam                             | Cute & Anxiety              | 5     | 2026-11-20 | 126  | 1:50   | 179  | 379    | 615  | Without the first 4 bars, which it repeats                                                                                                                                                                                                                                  |

Titles, tracks and dates come from the bought files. All of them stay on the beat from start to end. Pixel Memory fits least, because after 20 seconds something starts on every sixteenth, and all are about as loud. The beatmaps are as generated, and only the start of The Carol 3.0 was corrected. Of the songs from Icarus (Artronic Waves Remix) on, the owner has listened to Sparkle, Sad Girls Club and The Carol 3.0 with a click on every note, and they are fine. The tempo, bars and choruses of the others were only measured.

**Left out:** Light It Up from BURN and the intros of Loossemble and One of a Kind, because they only have 42 to 54 seconds, and the shortest original song has 69. The instrumental of Girls' Night and the English version of Sensitive were left out too.

**The fan-made charts are worth replacing.** In Blue Blood, 48% of the easy notes are within 30 ms of an eighth note, where chance would give 35% and an original song such as Hi High has 99%. Its files also state about twice the real length, and hard needs three fingers at one point. Virtual Angel is better in time, with 82%. In both, easy and normal show 13 lanes, and easy has no holds. The fan build's Blue Blood is also the demo version, and ours is the one from Hyper-Ego.

## Tried in the game

Goddess was added in a test copy of the panel and played in the emulator, with a program that touches the lanes at the times in the beatmap:

- It is at the front of the song list, with its picture and colours. The download works.
- All three beatmaps run to the end, with 4, 7 and 13 lanes. Lane 0 is on the left. The game counts as many notes as we do: 165, 349 and 616.
- The notes stay in time. On normal, all 349 were "super perfect", from the first to the last. The music did not drift between second 5 and second 76.
- Stars, record and league score are saved, and still there after a restart.
- Once hidden, it is gone from the list. The league and the records still open, and the score stays.
- Blue Blood plays our audio instead of the fan-made one.

**The sound is late in the emulator,** by up to 200 ms on easy and less on harder levels. Original songs are late as well: on hard, Stylish by 9 ms and Satellite by 100, with Goddess in between at 35. So timing by ear has to be judged on a real phone.

**The first 14 songs were played in the emulator** on December 24, 2026, each on one level, with the cards, borders and backgrounds of their albums. The game and the server counted the same number of notes for each, and the server accepted every result:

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

**On December 25, `sslo emulator play` played all the others,** also one level each, and Blue Blood and Pixel Memory again with their new beatmaps. It hit every note, and the server accepted every result:

| Song                          | Level  | Notes |
| ----------------------------- | ------ | ----- |
| Icarus (Artronic Waves Remix) | Easy   | 171   |
| Icarus (Artronic Waves Remix) | Hard   | 524   |
| Blue Blood (DEMO Ver.)        | Normal | 290   |
| Icarus (G-high Remix)         | Normal | 269   |
| Icarus (EL CAPITXN Remix)     | Hard   | 561   |
| Love Poison                   | Normal | 312   |
| Afterglow                     | Hard   | 439   |
| Fragile Eyes                  | Easy   | 168   |
| Plastic Candy                 | Hard   | 606   |
| Algorithm (Eng Rock Ver.)     | Normal | 319   |
| Blue Blood (new)              | Hard   | 465   |
| Pixel Memory (new)            | Hard   | 390   |
| From Wings To Soul            | Hard   | 303   |
| Born Stunner                  | Normal | 277   |
| Icarus Gang                   | Hard   | 557   |
| Hyper Crush                   | Easy   | 107   |
| url                           | Hard   | 313   |
| Sparkle                       | Normal | 264   |
| Flower Rhythm                 | Hard   | 489   |
| Candy Crush                   | Normal | 286   |
| Air                           | Hard   | 499   |
| Unf/Air                       | Easy   | 129   |
| Distress                      | Hard   | 524   |
| Butterfly Effect              | Normal | 312   |
| Club for the Broken           | Hard   | 304   |
| Obsessed                      | Easy   | 188   |
| Verified Beauty               | Hard   | 438   |
| Did You Wait?                 | Normal | 238   |
| Je Ne Sais Quoi               | Hard   | 482   |
| Lucid                         | Normal | 339   |
| Love Me Like                  | Hard   | 500   |
| My Secret Playlist            | Easy   | 145   |
| Kehwa                         | Hard   | 430   |
| Sad Girls Club                | Normal | 268   |
| Video Game                    | Hard   | 576   |
| Nokia                         | Easy   | 99    |
| Addiction                     | Hard   | 379   |
| Born Stunner, as a single     | Hard   | 452   |
| The Carol 3.0                 | Hard   | 472   |
| Sweet Crazy Love (Eng Ver.)   | Hard   | 478   |

In Plastic Candy it needed three attempts: twice, it missed one note after a combo of 361. The beatmap has nothing unusual there, and the reason is not known.

**The 43 songs of Loossemble and Yves followed on the same day,** also one level each. It hit every note, and the server accepted every result. Only "mom" missed one of its 600 notes the first time, and none the second time:

| Song                        | Level  | Notes |
| --------------------------- | ------ | ----- |
| Sensitive                   | Hard   | 399   |
| Real world                  | Normal | 240   |
| Colouring                   | Hard   | 463   |
| Newtopia                    | Easy   | 139   |
| Strawberry soda             | Hard   | 483   |
| Day by day                  | Normal | 321   |
| Girls' Night                | Hard   | 529   |
| Moonlight                   | Easy   | 145   |
| Boomerang                   | Hard   | 414   |
| He Said I Said              | Normal | 294   |
| Truman Show                 | Hard   | 490   |
| Starlight                   | Easy   | 116   |
| DIORAMA                     | Hard   | 609   |
| LOOP                        | Normal | 262   |
| Afterglow                   | Hard   | 342   |
| Goldfish                    | Easy   | 185   |
| FANATICISM                  | Hard   | 566   |
| TTYL                        | Normal | 322   |
| Cotton Candy                | Hard   | 448   |
| Confessions                 | Easy   | 137   |
| Hocus Pocus                 | Hard   | 423   |
| Secret Diary                | Normal | 288   |
| Viola                       | Hard   | 450   |
| Hashtag                     | Easy   | 96    |
| Gone Girl                   | Hard   | 357   |
| Tik Tok                     | Normal | 276   |
| DIM                         | Hard   | 660   |
| White cat                   | Easy   | 131   |
| Soap                        | Hard   | 412   |
| Aibo                        | Normal | 252   |
| Do you feel it like i touch | Hard   | 320   |
| Study                       | Easy   | 179   |
| mom                         | Hard   | 600   |
| It                          | Normal | 290   |
| HALO                        | Hard   | 540   |
| NAIL                        | Easy   | 108   |
| Break it                    | Hard   | 650   |
| birth                       | Normal | 180   |
| Too Much                    | Hard   | 532   |
| Polaroid                    | Easy   | 138   |
| Hysteric                    | Hard   | 366   |
| Bat                         | Normal | 198   |
| Bat                         | Hard   | 321   |
| Adam                        | Hard   | 615   |

**Not tried yet:** the other levels of these songs, the iPhone, and whether the beatmaps are fun.

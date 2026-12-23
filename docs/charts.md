# The .seq chart format

What the fields in a `.seq` file mean, for making custom charts later. `packages/toolkit/seq.py` reads and writes the format.

This comes from the 3.12.4 client code (`libil2cpp.so` and `libseq.so`) and was compared with the two bundled charts and the 345 files in `work/fan`. Nothing here has been watched running on a device. Guesses are marked **unconfirmed**.

## Lanes

`info.type` picks the mode. The difficulty the player selected does not.

| Type | Mode            | Channels used         |
| ---- | --------------- | --------------------- |
| 104  | easy, 4 lanes   | 0, 4, 8, 12           |
| 107  | normal, 7 lanes | 0, 2, 4, 6, 8, 10, 12 |
| 113  | hard, 13 lanes  | 0 to 12               |

- A channel is a position on a 13-lane board, so all three modes share one coordinate system. Any other type is treated as 104.
- Channel 0 is the leftmost lane. This is from the layout code, and is **unconfirmed** on screen.
- Events on a channel the mode does not use are ignored. They are not drawn, judged or counted. Many easy and normal charts have leftover notes on channels 13 to 31.

## Notes

Every note is one event with a tick, a channel and a property. The property gives the note type:

| Property  | Meaning                                 |
| --------- | --------------------------------------- |
| 0         | tap                                     |
| 11        | start of a hold, group 1                |
| 12 to 19  | joint of a hold, group 1. Charts use 12 |
| 21        | start of a hold, group 2                |
| 22 and up | joint of a hold, group 2. Charts use 22 |

- A hold is its start plus every later joint of the same group, up to the next start of that group. The last joint is the end. A joint can be on any lane, so holds can move sideways.
- The two groups exist only so that two holds can overlap. The game code uses the property for nothing else, so three overlapping holds are impossible.
- A hold must not start on the tick where another hold of the same group ends, because the new hold would take the old one's last joint. Leave a few ticks, or use the other group. Neighbouring ticks can merge when the client applies the player's sync setting.
- The code also supports slides: several joints of one group on the same tick, on different lanes, linked in ascending property order (12, 13, 14...). No chart we have uses this.
- `duration` is not used for notes. It is 0 except in the two ARTMS songs.
- `objectId` is 0 for almost all notes. Four songs also use 2, 7, 12 or 14, and the client counts those like any other.
- The note count is taps + hold starts + joints.
- Combo during a hold rises six times per beat, so the BPM affects scoring as well as looks.

Events must be in tick order. The client never sorts them.

## Channels 31 and 13

**Channel 31, object 1** starts the music. The client starts the audio at the first event whose `objectId` is 1. Every chart has exactly one, on channel 31 at tick 0. To delay the music, move this event. The Bluetooth delay setting looks for the event by channel 31, so keep it there.

**Channel 13** holds markers for the chart editor. The game does not act on them.

- Property 0 on the last tick (`tickLength - 1`) marks the end of the song.
- Properties 1001 and 1002 in the tutorial mark where each instruction starts and ends. The client does not read them. It uses its own "measure-beat" strings in `KeyVaultData` (`4-1`, `7-3`, `12-1`...), which give the same positions.

**Object 1's data** is an audio file name. Normal play ignores it: the audio path comes from the music table, or is fixed for the tutorial and sync songs. Only a developer test loader reads the name. It is null-terminated and appears to be padded to 4 bytes (**unconfirmed**).

## Info fields

| Field                                             | Value                             | Used by the client                                           |
| ------------------------------------------------- | --------------------------------- | ------------------------------------------------------------ |
| layout                                            | 102                               | yes, other values can be rejected or read as an older format |
| tickLength                                        | last tempo's `tickEnd`            | yes, for the end of the song                                 |
| secLength                                         | last tempo's `secEnd`             | yes, the song stops here                                     |
| tickPerBeat                                       | 256                               | yes                                                          |
| tempoCount, objectCount, channelCount, eventCount | 1, 256, 32, number of events      | yes                                                          |
| measureCount                                      | sum of the tempos' `measureCount` | yes, must cover every event                                  |
| beatCount                                         | `ceil(tickLength / 256)`          | no use found. It is 0 in 23 charts                           |
| type                                              | see Lanes                         | yes                                                          |

- Each channel's event count must be exact. The native library allocates memory from it, then writes that many events without checking.
- An event after the last measure gets a time of 0 seconds.

## Tempo fields

With `bps = bpm / 60`:

- `ticksPerSec = bps * 256`, `ticksPerMeasure = 1024`. The other rates are simple inverses and quarters of these.
- `sec` and `secEnd` are 32-bit floats rounded to 0.1 ms. Each tempo starts at the previous one's `tickEnd` and `secEnd`.
- `measureCount = ceil(ticks / 1024)`.
- `measureStart` is the previous tempo's `measureCount`. That is only correct for two tempos, but the charts with three (11001 and 9002) are written this way.
- The first tempo must start at tick 0.

Charts with several tempos also need `isMultiTempo` set in the music table. Without it the client uses the first tempo for scrolling and combo. Note times are still correct.

## Checks against real charts

- `packages/toolkit/seq.py` rebuilds all 345 files byte for byte: 291 in the cache and 54 in the bundle. The sets overlap.
- In all of them, events are in tick order, channel counts are exact, and there is one music event at tick 0.
- Songs 24001 and 24002 (ARTMS, "Blue Blood" and "Virtual Angel") look fan-made. Their easy and normal files say type 113, so the client will show 13 lanes.

## SSuRGents levels

We no longer need these, but the mapping is known. Lane numbers match channels, and times are seconds rounded to 1 ms.

| Archetype | Meaning                                                          |
| --------- | ---------------------------------------------------------------- |
| 1         | tap: lane, time                                                  |
| 2         | hold start: lane, time                                           |
| 3         | hold joint: lane, time, index of the previous entity in the hold |
| 5         | line between two linked entities, adds nothing new               |
| 0, 4      | setup, no data                                                   |

Archetypes 1, 2 and 3 add up to the stated note count in all 96 levels. In the 93 levels with a single BPM, every time falls on a 256-per-beat tick, so they were probably exported from the original files. That lanes are not mirrored is **unconfirmed**.

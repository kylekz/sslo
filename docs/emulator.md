# Trying things in the game

How to see a change in the real game, in the Android emulator, without touching the server somebody plays on. Everything here was **seen live** on December 24, 2026.

The [README](../README.md#setup) has the one-time setup, with an emulator called `sslo`.

## 1. Start a sandbox

```bash
docker compose up -d postgres floci mailpit
docker compose stop caddy                 # it has the ports of the sandbox, if it runs
sslo sandbox <name> --seed custom         # the first time, later without --seed
```

It is a game server and an admin panel with a database (`sandbox_<name>`) and game files (`work/sandbox`) of their own. A new one starts with the original game and all our albums, or with `--seed retail` only with the original game. It prints the address of the panel, a file with a login, and one `export` line. **Run that line in every other terminal,** or commands such as `sslo cards` and `sslo seed save` work on the database for development.

- Run it in the background if you are an agent, and stop it with `kill` or Ctrl+C. The same name continues where you stopped.
- `sslo sandbox <name> --delete` removes the database. Stop the sandbox first.
- `--simulator` makes it one for [the iPhone game](mod.md#the-simulator) instead. The files for the game contain the address of the server, which is another one there.
- Only one can run at a time, because the patched game always uses port 8080. If something answers there, find out whose it is before you stop it.
- `sslo album add` starts a panel of its own, so stop the sandbox while it runs.
- The panel reads the login file's ID and password. You rarely need them, because `sslo album add` signs in by itself.

## 2. Start the game

```bash
sslo emulator boot      # if it does not run yet
sslo emulator install   # once, and after each `sslo build android`
sslo emulator reset     # a new phone: no account, no downloads
sslo emulator start
```

| Command         | What it does                                                                        |
| --------------- | ----------------------------------------------------------------------------------- |
| `shot <file>`   | A screenshot, 1000 pixels wide                                                      |
| `tap <x> <y>`   | Touches a place, in the coordinates of that screenshot                              |
| `type <text>`   | Writes into the field you tapped before, and closes the keyboard                    |
| `log`           | What the game printed since `start`, with its errors                                |
| `stop`, `start` | Restarts the game. Needed after each publication, because it loads tables only then |

**After `boot` and `reset`,** the first `start` sometimes only shows the home screen. Run `start` again.

## 3. Make a player

Take a screenshot after each step, because loading times differ.

| Screen                                                      | Tap                                                            |
| ----------------------------------------------------------- | -------------------------------------------------------------- |
| Terms, after about 25 seconds                               | Both boxes (155, 387) and (446, 387), then OK (800, 387)       |
| Tutorial? Not in a game built with `--skip-tutorial`        | Skip (390, 396)                                                |
| Loading for up to a minute, then a download of about 480 MB | Download (610, 396), then wait about a minute                  |
| "Touch to start"                                            | Anywhere (500, 260)                                            |
| Kind of account, Guest is chosen                            | OK (500, 396)                                                  |
| Welcome                                                     | Next (500, 396)                                                |
| Nickname                                                    | The field (500, 211), then `type Tester`, then Next (500, 396) |
| Are you sure?                                               | Yes (610, 396), then wait about 15 seconds for the lobby       |

The boxes accept our own terms and privacy policy (`apps/server/src/http/InfoPages.ts`). The project's owner allowed that for the emulator.

**At later starts,** the game goes to the lobby by itself in about 25 seconds. On the way there, the first time too, it can show:

- Once a day, the attendance calendar: X (847, 46). If there is a reward: OK (500, 396) twice, and then the X.
- At every start of a guest, a window about the sign-up event: X (847, 46).
- On the first visit to a screen, a picture that explains it: X (911, 35).

## 4. Find your way

| Where              | Tap                                                                                                                     |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Lobby to song list | Ready (838, 406)                                                                                                        |
| Next song          | The card to the right of the middle one (672, 200). Right after opening the list, it is at (555, 200)                   |
| Difficulty         | Easy (908, 152), Normal (908, 226), Hard (908, 298)                                                                     |
| Deck               | (360, 408). Its help has two pages, and (918, 408) turns to the second. "Auto Equip" (777, 201) fills it, OK (610, 396) |
| A card in large    | Tap it in the deck, for example (440, 200). X (905, 87) closes it                                                       |
| Card book          | From the deck: (95, 135), then "See Group" (312, 91). Turn the pages with (918, 306), and tap the album                 |
| Start the song     | (830, 425), then the download (610, 396) and Done (500, 396) the first time. The game says it has 0 MB                  |
| Record of the song | (170, 418)                                                                                                              |

A song costs a headphone. The first notes come 7 to 10 seconds after the start, or about 19 with a complete theme, because an intro with the cards comes first. If nobody touches the lanes, it is over 4 to 10 seconds later. **Take a picture every second** from 10 to 30 seconds after the start, to see the background and the notes. "TRY AGAIN" has buttons for the song list (683, 308), the lobby (498, 308) and another try (313, 308).

## 5. Let it play a song

Choose a song, a level and a deck, so that the Start button is on the screen. Then:

```bash
sslo emulator play            # presses Start, plays the song and prints the result
sslo emulator play --again    # the same from "TRY AGAIN", after a song that ended early
```

It finds out from the server's database which song the game has started, so nobody has to name it. That is the database of the `export` line. The beatmap is the one that the player's game has, also for songs of the original game.

**What it proves:** the game accepts the beatmap, every note can be hit, the song ends, and the server accepts the result. **What it cannot tell** is whether the notes fit the music. It only follows the beatmap, so it also hits every note of one whose bars begin on the wrong beat. Somebody has to listen.

- The first time, the game asks for the download of the song. Tap Download (610, 396) and then Done (500, 396) in another terminal. The song starts by itself after that.
- A deck without cards is fine.
- After the song, tap OK (500, 396) until there are no more rewards, and Music Select (830, 425).
- It takes as long as the song. You can take screenshots meanwhile, but do nothing heavy on the computer, or notes are missed. It says how late its latest touch was. Usually nearly every note is "super perfect".
- It only works in the emulator, because it needs root to use the touch screen directly. `sslo emulator tap` is far too slow for notes.

**How it works:** `packages/toolkit/game/touches.ts` turns the beatmap into fingers that press, slide and lift. The game does not say when the music begins, so `first-note.ts` watches the first note fall, in small raw pictures of the screen, and works out when it reaches its ring. From then on, `player.ts` goes by the clock.

## 6. Cards to look at

```bash
sslo cards Tester "<theme>"
```

The player gets every card of a published theme at the next login. The grades take turns, so you see all five borders. Restart the game, then use "Auto Equip".

## When something is wrong

- **Endless loading** is usually an exception in the game, because a reply has the wrong shape. `sslo emulator log` shows it, and `work/sandbox/<name>.server.log` the last call before it.
- **Back to the title screen** means that the server refused a call with -1000. The log of the server names the call. The game [hangs there](boot-flow.md#codes-worth-knowing), so stop it and start it again.
- **An old picture:** the game keeps files until their address changes. `reset` removes them all, and the player too. Guests cannot come back after that.
- **Sound:** the emulator plays it late, by up to 200 ms. Judge timing on a real phone.

## Leave it as you found it

Stop the game with `sslo emulator stop`, the emulator with `sslo emulator off` if you started it, and the sandbox. Delete the sandbox when nobody needs its content.

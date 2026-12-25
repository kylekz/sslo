# Our own code in the game

How we add windows, buttons and other things that the original game does not have. So far these are the [test tools](#the-test-tools). [patches.md](patches.md) is about changing what is there.

**Seen live** on December 26, 2026, in the Android emulator and [in the iPhone simulator](#the-iphone). The same day, both windows also worked on a real iPhone, where the server answered their calls.

## How it works

The game is made with Unity, and its C# code is compiled into `libil2cpp.so`. We add a small library of our own next to it, `libsslo.so`, written in C (`packages/toolkit/mod`).

1. **Loading it.** `libil2cpp.so` has a list of the libraries that it needs. `loadMod` in `game/mod.ts` adds ours to it, so Android loads both together. The name goes into the place of `UnityAdsEngineSetDidFinishCallback`, which nobody uses.
2. **Finding things.** Unity keeps the names of all classes, methods and fields, and offers functions to look them up and call them (`il2cpp.h`). So nothing depends on addresses. `sslo code` shows the names.
3. **Getting a turn.** Unity calls some methods by itself, such as `Start` when a window opens. It takes their address from a table in memory, and `replace` puts ours there. `start.c` does this for `Popup.Start`, which every window has, and for `ScrollRect.LateUpdate`, which runs in every frame for everything that scrolls. Ours call the original and then look at which one it is. No code of the game is changed for that, which iOS would not allow while an app runs.
4. **Building a window.** We open one of the game's own layouts, copy its buttons, and change texts and places. So everything looks like the rest of the game.
5. **Reacting to a tap.** `onTap` gives a button a new event that leads to our code.
6. **Talking to the server.** `request` uses the game's own `Client.request`, with its encryption and login. A new call needs a handler on the server, like any other.

## The test tools

```bash
sslo build android --test-tools
sslo emulator install
TEST_TOOLS=true sslo sandbox <name>
```

They are a section at the top of the game's settings:

- **Diamonds** opens a window that gives the player 100, 1,000 or 10,000 diamonds (`test-tools.c`).
- **Cards** opens a list of every card, by album and theme (`card-list.c`). A tap gives the player that card, and the game shows it like any new one. "Grade R" changes the grade for all of them, and "Next album" jumps on. The list has everything that the player's game knows, also limited themes that are not on sale and the five power-up cards.

- **Only games built with `--test-tools` have them.** Others do not contain the library at all.
- **The server refuses their calls without `TEST_TOOLS=true`** (`game/TestCalls.ts`). Never set it on a server with other players: anyone can change their game and send these calls, and what they give is real there.
- Building them needs Xcode's command line tools and the linker `ld.lld`, which comes with Rust or `brew install lld`.

## Adding something

`game.h` lists what there is to work with.

- **Choose a layout.** The game has about 150 below `Prefabs/Popup/`, also some that it never opens. This lists them:

  ```bash
  grep -aoE 'prefabs/popup/[a-z0-9_/]+' work/app/base/assets/bin/Data/globalgamemanagers | sort -u
  ```

  `Custom/Popup_Info_ChangePassword` has three fields for passwords, and opens with our own texts (**seen live**). The musicbattle ones belong to a mode that was never finished: their classes have no code.

- **Find a class** with `sslo code android 'class:^Popup$'`. It also shows the namespace, which `find` needs.
- **Look inside.** The log has the name of every window that opens. `describe` prints every part of a window with its name. `adb logcat -s SSLO` shows it. Names in quotes are complete, also with a dash at the beginning.
- **Many methods are missing.** Unity leaves out what the original game does not use. Look for each with `sslo code android --names`, and for others with the same name but different parameters.
- **Copies still do what the original does.** A copied button closed the window until `onTap` replaced its whole event.
- **Unity prepares a window after `openPopup` returns.** Give texts to `Params`, because it writes them into the window again.
- **Balances are the game's own.** After the server changed one, change it in the game as well, with the setters of `UserControl`. See [shop.md](shop.md#correcting-a-balance).
- **Give things like the server does.** Rewards in a reply have the form from [cards.md](cards.md#9-the-reward-object). `onGranted` in `card-list.c` hands them to `ProvideControl`, which adds them and opens the right window.
- **Long lists need few parts.** The list of cards has 1,805 entries, but only six rows of nine. They move along while the player scrolls, and get other cards.
- **Only use C# in the main thread.** Code that Unity calls runs there. The thread in `start.c` is the exception, and has to register itself first. Without that, the game sometimes ended at the start.
- **Keep what only you know.** The garbage collector does not see our variables. An object that nothing in the game refers to needs a handle, see `keep` in `card-list.c`.
- **A mistake closes the game.** `adb logcat -b crash` shows where.

**What this cannot do:** new C# classes, and layouts made in Unity. The game can load such layouts from a bundle, which `CardDetailView.LoadAssetBundle` does for the space behind some cards. They would need the editor of Unity 2020.3.25, and nobody has tried.

## What could come next

Nobody has tried any of this. It was only read from the code, as a place to start.

| Idea                                                          | What the game already has                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A practice mode                                               | Rehearsals. `GameControl.SelectedRehearsal` is always off, but the loading, song and result screens still ask for it (`RehearsalModeState`). `RehearsalConfigPopup` has the settings, and our server [answers the calls](song-loop.md#gamerehearsalstagestart-params-uid-token-musiccode-difficulty-noticeversion) |
| Songs that play themselves, such as to check a beatmap by ear | `IngameView.IsAutoPlay`. `UpdateViewNotes` still looks at it in every frame, and then calls `UpdateAutoPlay`. There is also `IsTestMode`                                                                                                                                                                           |
| Marking a wrong place in a beatmap while it plays             | Nothing. It needs a button, a call and a mark in the panel's editor                                                                                                                                                                                                                                                |
| More about a result, such as early and late                   | `CheckJudgementByTiming` knows how far off each note was                                                                                                                                                                                                                                                           |
| Playing against an earlier run                                | The layouts of the unfinished music battle                                                                                                                                                                                                                                                                         |
| Slower songs                                                  | `AudioSource.set_pitch`. Whether the notes would follow is open                                                                                                                                                                                                                                                    |

**Most of these need more than `replace`.** It only catches methods that Unity calls by itself. When the game calls its own methods, it jumps to them directly. Such a method needs a change in the code of both versions, as in [patches.md](patches.md#adding-a-patch), which then jumps to ours.

**Others who do this:** Beat Saber on the Quest is a rhythm game that is made the same way, and its players wrote [a guide for mods](https://bsmg.wiki/modding/quest/intro.html). [frida-il2cpp-bridge](https://github.com/vfsfitvnm/frida-il2cpp-bridge) looks into a running game, which could save time while exploring. Neither knows this game.

## The iPhone

`sslo build iphone --test-tools` puts the same code into the library that the iPhone game [already loads](patches.md#filling-the-iphone-duos-screen). Only the name of the game's code and the way to print differ.

**Seen live in the simulator:** both windows, the calls to the server, scrolling, and five starts in a row. The code is the same as on Android. On a real iPhone, the game starts and signs in with it, and both windows give what they should (**seen live**, in the log of the server). Nothing in the game's code is changed while it runs, which iOS would not allow there.

To use it on a phone with [a server of your own](deployment.md#next-to-development-on-the-same-computer), put `TEST_TOOLS=true` into `.env.prod`, then run `sslo --prod up`, `sslo --prod build iphone --test-tools` and `sslo --prod iphone install`. A build with another `IPHONE_BUNDLE_ID` is a second app next to the usual game.

### The simulator

```bash
TEST_TOOLS=true sslo sandbox <name> --simulator
sslo simulator --test-tools
```

The second command builds the iPhone game for the simulator of this Mac, installs it and opens it, which takes a few seconds. It uses the simulator that runs, or `--device "iPhone 18 Pro"`. Without `--test-tools`, it is the normal game, so other changes for the iPhone can be tried there too. It needs a Mac with Apple silicon.

The game is only made for real iPhones, so `game/simulator.ts` changes a copy (**seen live** with iOS 27.0):

- **Every program in the app says that it is for the simulator.** The code itself stays the same.
- **The frameworks say that they were made with an old SDK.** With a new one, iOS refuses them, because they name some folders twice.
- **`iphone/SimulatorGraphics.m` makes up for the graphics driver,** which can do less than the one of a real iPhone.

**What it cannot tell:** how fast the game is, whether songs are in time, and whether iOS on a real iPhone accepts a change.

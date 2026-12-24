# SuperStar LOONA revival

A replacement server and an admin panel for SuperStar LOONA 3.12.4, a rhythm game that was shut down, plus the tools that point the original Unity game at our server. The panel is for making new content, as the game's own staff would: the original albums are only the data it starts with.

## Read first

Read the relevant doc **before** working in an area. The [README](README.md) has the layout of the repository and the setup.

| When you work on…                                                    | Read                                                                                   |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| The server: calls, services, database, tests                         | [server.md](docs/server.md)                                                            |
| Docker, `.env`, running it on a real server                          | [deployment.md](docs/deployment.md)                                                    |
| Any game call: its real name, whether we answer it, who describes it | [api.md](docs/api.md)                                                                  |
| Launch, login, or what every reply needs                             | [boot-flow.md](docs/boot-flow.md)                                                      |
| Accounts, tokens, linking, deleting                                  | [accounts.md](docs/accounts.md), [account-linking.md](docs/account-linking.md)         |
| Songs, results, rankings                                             | [song-loop.md](docs/song-loop.md), [charts.md](docs/charts.md)                         |
| Cards, packs, upgrades, card book                                    | [cards.md](docs/cards.md)                                                              |
| Shop, currencies, mailbox, profile                                   | [shop.md](docs/shop.md)                                                                |
| Missions, attendance, league                                         | [missions.md](docs/missions.md)                                                        |
| The game's data tables and files                                     | [asset-tables.md](docs/asset-tables.md)                                                |
| What we change in the game itself, on Android and iPhone             | [patches.md](docs/patches.md)                                                          |
| The admin panel                                                      | [admin.md](docs/admin.md)                                                              |
| Making an album, with cards, borders and songs                       | [new-content.md](docs/new-content.md), step by step                                    |
| How songs and beatmaps are made up                                   | [songs.md](docs/songs.md), [charts.md](docs/charts.md)                                 |
| Trying something in the game                                         | [emulator.md](docs/emulator.md)                                                        |
| Lint rules, formatting, git hooks                                    | [tooling.md](docs/tooling.md), [packages/lint/README.md](packages/lint/README.md)      |
| Effect                                                               | `packages/auth/node_modules/effect/AGENTS.md`, and `src` next to it. Never from memory |

## Never

- **Contact Dalcomsoft's servers**, from the game, a script or a test. Some may still be online.
- **Install or run the fan build** (`content/build11-aligned-debugSigned.apk`). Its files are only read.
- **Let a purchase with real money begin.** Every `…Begin` call has to be refused.
- **Commit files of the original game.** They stay in `content/` and `work/`, which git ignores. Pictures for new content go into `custom/`.
- **Commit anything private**: accounts, certificates, devices, or the address of someone's computer. Write `100.x.y.z`.

## Working here

- Use Bun and the scripts in the root `package.json`, not npm or pnpm. `bun run test` needs the containers `postgres`, `floci` and `mailpit`: `docker compose up -d postgres floci mailpit`.
- Commit finished work straight to `main`. There is no remote.
- Only add things in database migrations. Never edit one that is already committed.
- Several sessions can work at once. Look before you use port 8080, 3100 or the emulator, and stop only what you started.
- **For experiments, use `bun run sandbox <name>`.** It starts the server and the panel with a database and game files of their own. The database `sslo` and the files in `work/cdn` and `work/catalog` belong to the iPhone build, so do not run `bun run assets` for an experiment. Publish to `sslo` only when asked to.
- **Try changes the game can see in the Android emulator**, as [emulator.md](docs/emulator.md) shows. Tests cannot tell whether the client accepts something.
- For a new call, also change its row in [api.md](docs/api.md) and add it to `replies.test.ts`. After a change to a reply on purpose, try it in the game, then run `bun run test -u` in `apps/server`.
- The panel uses stock shadcn components with Base UI in the Mira style. Do not design its look.

## Code

- The lint enforces most rules: no `any`, no `!`, and no `as` without a `SAFETY:` comment. Fix the cause instead of suppressing a rule. A hook in `.claude/settings.json` formats and lints each file after an edit.
- Model states so that wrong ones cannot be written down, and parse input once, where it comes in.
- Comments are brief and written for someone new to the code who knows what the project is for. Use `/** */` when one needs several lines, without JSDoc tags.
- Names, codes and odd values that the client dictates stay as they are. Say in a comment why, and where it was seen.

## Docs

- Write short sentences in plain English. Say what is true now, not how it came about.
- Mark how sure a statement about the game is: **seen live** if the running game confirmed it, **unconfirmed** if it is a guess. Everything else was read from its code or files.
- Change the doc together with the code. When a doc and the code disagree, find out which is right and fix the other.

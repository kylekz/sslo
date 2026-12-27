# The game server

How `apps/server` is built, and what to know before running it for real players.

It is written in TypeScript on Bun, with [Effect](https://effect.website) for everything that can fail or needs something else, and [Drizzle](https://orm.drizzle.team) with Postgres for the data. File names below are relative to `apps/server/src`.

## How a call is answered

1. `http/GameRoutes.ts` decrypts the request and reads its class, method and parameters.
2. `game/GameServer.ts` finds the call by name. Unknown calls are logged and refused with -1000, which restarts the game instead of leaving a screen waiting.
3. The helpers in `game/GameCall.ts` check the session and the parameters:
   - `publicCall` needs no login.
   - `playerCall` needs one. It is for reading.
   - `playerTransaction` changes something. It locks the player's row until the end, so one player's calls run one after another and a failure undoes everything.
4. The handler, in a file such as `cards/CardCalls.ts`, calls a service such as `cards/Upgrades.ts`, which holds the rules.

`gameCalls.ts` lists every call, and `GameServices.ts` every service.

## Rules to keep

- **Never trust the client.** It is easy to modify, and nothing it sends is signed. Prices, odds, rewards and dates come from the server's tables and clock.
- **Charge exactly the table price.** No reply carries a balance. The client changes its own copy, and only a new login corrects it.
- **Report what players do with `did`.** Missions count it at the end of the call. See [missions.md](missions.md#how-the-server-counts).
- **Change balances through `Wallet`.** It writes each change to the `ledger` table with a reason.
- **Roll with `Dice`.** It uses a secure generator. Packs, cards from rewards, boxes and power ups are stored in the `rolls` table with their odds. Theme changes are not.
- **Pick error codes carefully.** Many leave a screen waiting forever. Use `refuse`, which sends `GameCode.Generic`, unless [cards.md](cards.md) or [shop.md](shop.md) says what another one does.
- **Give things with `Rewards`.** It takes [prizes](cards.md#prizes), which cover everything the original game gave, and handles full inventories and things the player already has.
- **Never let a real purchase begin.** `shop/ShopCalls.ts` refuses all of them, and a test checks each one.

## Values we chose

The original server's values are lost, so these are ours:

| What                      | Value                                                                           | Where                       |
| ------------------------- | ------------------------------------------------------------------------------- | --------------------------- |
| New players get           | 300 diamonds, 10,000 RP, 20 headphones and a [+ +] deck                         | `players/SignUp.ts`         |
| Pack odds                 | 75 / 20 / 4.5 / 0.5%, 5% prism, 10% in limited packs of 10                      | `cards/odds.ts`             |
| RP for a song             | A formula from the client, about 200 to 500, and up to 80% more by league class | `songs/scoring.ts`          |
| Streak bonuses            | A missed day starts the streak again. Each bonus pays once a month              | `attendance/Attendance.ts`  |
| A day of a calendar       | Opening the lobby counts. A missed day only costs time                          | `attendance/Calendars.ts`   |
| Returning players         | 30 days without a login, and then 14 days for the seven gifts                   | `calendars.ts`, in content  |
| Group and song of the day | From the date, the same for everyone                                            | `missions/Missions.ts`      |
| Limited packs             | 20% of the cards are from the theme, and at least one in a pack of 10           | The admin panel             |
| LE Packs, from events     | All cards are from limited themes, with the odds of a premium or prism pack     | `cards/odds.ts`             |
| Concert boxes             | [Listed in cards.md](cards.md#prizes)                                           | `cards/odds.ts`             |
| Missions from the pool    | None. Those in the pool take turns by the date                                  | `missions/Missions.ts`      |
| Boxes of events           | The amounts within [the ranges of the original](missions.md#collecting-events)  | `boxes.ts`, in content      |
| Power-up cards            | They are C cards of level 1                                                     | `cards/grades.ts`           |
| A choice between cards    | All limited themes, also the latest                                             | `selectors.ts`, in content  |
| Diamonds for songs        | None in the original game. Ours: 5 for 10 songs a day, 10 for the first 3 stars | The admin panel             |
| Seasons of world records  | Whole quarters, and diamonds only from 3,500,000 points on                      | `songs/WorldRecords.ts`     |
| Premium star pass         | 1,000 diamonds in the shop. The original was sold for real money                | The admin panel             |
| Wallpapers and offers     | Whatever staff ask for. The original sold profile pictures for real money       | The admin panel             |
| Duplicates                | 400 diamonds for a wallpaper and 30 for a picture, as the game's texts say      | `storeItems.ts`, in content |
| Mail                      | Kept for 30 days, or as long as an admin chose for a gift                       | `mail/Mailbox.ts`           |
| Play time rewards         | Only once that much time has passed since midnight in Korea                     | `attendance/Attendance.ts`  |

**Play time is counted by the clock.** The server only knows when players log in, not how long they play. For new players, and for anyone who has not logged in for 30 days, the time counts from the first login of the day. Everyone else still has a session and could have been playing since midnight, so it counts from there.

`/odds` shows the odds of packs, and of the boxes of an event while it is on. The "Drop Rate" button in the shop opens it.

## What the admin panel publishes

[The admin panel](admin.md) saves its decisions as one document, described in `packages/content/src/GameContent.ts`, and what players collect in tables. Each publication adds a row to `content_revisions` with a copy of both, and the newest one is live. The server reads it from the database, so it needs no restart, and several servers can run at once.

- `content/LiveContent.ts` finds the live revision, and the one that was live when a player logged in. A price must be the same in both, because the client takes the price it shows from its own copy of the balance.
- `content/LiveTables.ts` adds the revision to the tables that `assets` built. The version of a changed table changes too, so the game downloads it at its next start. Its address holds the number of the revision. An older one stays available for an hour after the next publication, for players who are still downloading it.
- **What players collect** is in the tables from `artists` to `song_files` in `packages/database/src/schema.ts`, which the panel edits. A new database gets them from the [seeds](#the-seeds). The server never reads the tables that are being edited, only the copy (`packages/content/src/catalog.ts`).
- **Events, star passes and attendance calendars** are in tables of their own, and their dates on a schedule in the document. [missions.md](missions.md#an-event-and-its-runs) explains both, and how to add another kind. [star-passes.md](star-passes.md) has what is special about passes. A publication only has the events that its schedule names.
- **Daily and weekly missions** are in a table as well, `regular_missions`, and how many come from the pool is in the document. Publications from before this have the original ten.
- **Wallpapers, sets of profile pictures and artist packs** are in tables of their own, and go live with the next publication once their album or artist is in the game. Offers wait for what is in them. `content/wallpaperTables.ts`, `profileTables.ts`, `artistPackTables.ts` and `bundleTables.ts` put them into the game's tables, and leave original rows alone that nobody changed.
- **The gifts for new and returning players** are in the document, because there is only one of each. Publications from before this have the original ones, switched off.
- **[News](news.md)** is in a table, and in the copy of each publication in the order of the lobby. The server sends it to the game directly, so a new banner does not need a download or a new login.
- **Missions that name something players do not have,** such as an unreleased theme or a hidden song, wait like new groups do (`packages/content/src/availability.ts`). The rest of the publication goes on, without the event.
- `packages/content/src/nextCatalog.ts` decides what of the draft can be published, and what has to wait.
- `content/catalogTables.ts` puts the copy into the game's tables. It compares it with the first revision, and leaves every row alone that is still the same. New things have numbers from 50,001 on. The game stores the numbers of songs, card edges, events, wallpapers and artist packs in 16 bits, so those start at 30,001, 1,001, 10,001, 10,001 and 1,001.
- **Nobody gets a card their game does not know**, because the game stops at one. It only downloads new tables when it starts. So packs draw from the cards that were published when the player logged in, and mail with new cards (`mail.revision_id`) stays hidden until the next login.
- **The same goes for songs.** Results, the league and the song of the day use the songs of the publication that the player logged in with, or of an earlier one.
- **Limited packs** are copies of the original offers in `rcs`, with new dates and prices. `catalog/originalReleases.ts` lists which offer sold which theme. Pale Blue Dot and new themes never had one, so the panel draws pictures for them.
- **Uploads** are in the tables `pictures` and `song_files`, and served below `/cdn/custom/`. None are deleted, because earlier publications still show them.
- Limited packs get codes from 10,000 on, premium star passes from 2,000 on, and offers of the panel from 20,001 on. They are never used twice, because the game keeps pictures under the code.

## The seeds

A database without content is filled once, from one seed or both:

| Seed     | What is in it                                                 | Where it comes from                                                                         |
| -------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `retail` | The original game as it was. It becomes the first publication | The game's files, which the kinds of content in `seed` read, such as `seed/collectibles.ts` |
| `custom` | Everything we changed and added. It becomes the second one    | `custom/seed`, and pictures and music in `content/seed`                                     |

**Choose once, when the database is new.** `custom` needs the files in `content/seed`, which are not in git. Whoever does not have them starts with `retail` and [adds our albums with their own music](../README.md#our-albums-with-your-music):

```bash
sslo up --seed custom                # or retail
sslo sandbox <name> --seed custom
```

- **The database remembers it,** in the table `database_seed`. Later starts need no flag, and refuse another choice.
- **Nothing is chosen for you.** Without the flag, a new database stays empty, and the server does not start on it.
- **Both commands run `apps/server/scripts/seed.ts`** before they start the server. [deployment.md](deployment.md#first-time) uses it without the `sslo` command.
- **Once a database has content,** only the panel changes it.
- **Older databases** have no record of it. `seed/seedOf.ts` recognises them by four members of ARTMS, whose names only our seed corrects, and writes it down at the next start.

`sslo seed save` writes what the panel has to the custom seed. It says which database it reads. That is the one in `.env`, unless you set the `export` line of a sandbox.

- **`custom/seed` has a file for each table,** with the rows we added, the columns we changed and the rows we removed. The key `//` says in words which row it is, and is never read. `publication.json` has the schedules, the prices, the song rewards and the date it was published, and `beatmaps` the beatmaps as they are in the panel. Seeds always hold real dates.
- **Numbers are fixed.** Players' cards and records refer to them, and the game stops at a card it does not know. So every new database has the same ones, and the panel goes on with the next.
- **Pictures and music** are named after the hash of their content. They are not in git, because music may not be, and card edges contain parts of original pictures. If one is missing or damaged, nothing is filled and the error names it. `sslo seed save` writes them again from any database that has them.
- **Only save what is live.** `sslo seed save` refuses if the draft has changes to publish. Things that have to wait for something, such as a theme that is not released, are saved too, and are still waiting in the new database.
- **Only save a database that came from this seed.** One with the retail seed is always refused, and so is an older one: two databases give the next number to different things. After someone else saved, make a new sandbox and add your changes there. This keeps the numbers that the seed already has, whatever comes in which order. Other databases, also the one for development, do not follow the seed. Only a new one gets what was saved.
- **Not in the seeds:** players, accounts, the activity log, earlier publications, and uploads that nothing refers to any more.

### A new kind of content

`seed/kinds.ts` lists the kinds of content. Each one fills its own tables while all of them are empty, so an existing database gets a new kind when the updated server starts. **It only gets what the original game had,** whatever its seed. What we made can need a theme, an album or a place on the schedule that this database does not have, or has under the same number for something else. Staff make it in the panel there.

1. Add the tables, with a primary key and foreign keys. Any type of column works.
2. Write `seed/<kind>.ts` like `seed/collectibles.ts`: a name, the tables with parents first, and an effect that adds the original game's rows. Give them fixed numbers. Then add it to `CONTENT_KINDS`.
3. If players get it through publications, add it to `readCatalog` and `nextCatalog`, which both publications of a new database are made with. Older publications lack it, so it needs a default in the schema. If players could use the originals all the time, such as the free wallpapers, name the parts of the catalog in `inCatalog`. Then the server adds the originals to older publications as well, and nobody loses them until the next one.
4. Make our own content in the panel of a sandbox, publish it, and run `sslo seed save`. Nothing has to be written for that. Uploads are found by their path in any column, except that several sizes under one path need a line in `seed/uploads.ts`.

## Not included

- The original recommended offers. Limited packs, star passes and the [offers of the panel](shop.md#recommended-offers) are ours.
- The superstar league and the arena, ads and their rewards, and gifts to friends.
- Jump up tickets, and headphone gifts in the league.
- The lobby tutorial.

## Configuration

`.env.example` in the root folder lists every setting except `NODE_ENV`. The server, the panel, the `sslo` command and Docker Compose all read the same `.env`, or `.env.prod` after `sslo --prod`. The server checks its settings and all tables when it starts, and stops if something is missing.

## Emails

Emails go through Amazon SES. For development, `docker-compose.yml` runs [floci](https://github.com/floci-io/floci), which stands in for SES, and Mailpit, which shows the emails at <http://localhost:8035>. The code is the same for both. Only `AWS_ENDPOINT_URL_SESV2` differs, and production leaves it out. Without `EMAIL_FROM`, emails are only written to the log.

A new SES account can only send to addresses it has verified, until Amazon lifts that limit.

## Database

`packages/database/src/schema.ts` describes the tables. After changing it, run `bun run db:generate` in `packages/database` and commit the new migration. The server applies migrations when it starts, one server at a time. `bun run db:migrate` does the same without starting it. After that, the server adds content that a new version brought, from the [seed](#the-seeds) of the database.

Every hour, `Cleanup.ts` deletes expired logins, codes and mail, missions and opened mail after 30 days, those of an event or a week of a star pass 30 days after the end, and guests who chose no nickname within 7 days.

## Tests

`bun run test` in `apps/server` needs the database and the email stand-in: `docker compose up -d postgres floci mailpit`. Each test file makes a database of its own there and deletes it afterwards, so locks and constraints behave as in production.

- **Replaced in tests:** the clock, emails (`Outbox`), password hashing, the settings and the game's files, for which `CatalogTest.ts` has a small set with round numbers.
- **Chance** decides as usual, unless a test loads the dice: `LoadedDice.next(0.5)` sets the next random numbers, and `LoadedDice.always(0)` all of them. The real odds still apply.
- **`replies.test.ts`** makes every call there is and compares the whole reply with the saved one, because the client can stop at a missing field. After a change on purpose, try it in the game first, then save the new replies with `bun run test -u`. A new call has to be added there.
- **`firstStart.test.ts`** and **`seeds.test.ts`** fill databases from made-up game files (`GameFiles.ts`), and save and restore a panel's content.
- **`originalMissions.test.ts`** compares all original missions with their texts, and plays one event from the first mission to the last bonus, in both seeds. **`originalPasses.test.ts`** does the same for star passes, **`originalCalendars.test.ts`** for attendance calendars and the gifts for new and returning players, and **`originalStoreItems.test.ts`** compares wallpapers, profile pictures and artist packs. All need the game's files.
- **`customSeed.test.ts`** checks the real custom seed: that its numbers stay, and that nothing it refers to is missing. On a computer with the game's files and `content/seed`, it also fills databases from both seeds and compares a hash of each table. After `sslo seed save`, update those with `bun run test -u`.

## Running it for real

[deployment.md](deployment.md) has the steps. What else is good to know:

- Without Docker Compose, mount the game's files at `/content/work`, and serve HTTPS with `TLS_CERT_FILE` and `TLS_KEY_FILE` or a proxy. Name the proxy's network in `TRUSTED_PROXIES`, or all players share one rate limit.
- `/health` answers 200 when the server and its database work, and 503 otherwise.
- One network can make 600 game calls a minute. [accounts.md](accounts.md#limits) has the limits for signing in. Rate limits and short caches live in memory, so with several servers, each one counts for itself.
- Logs are JSON when `NODE_ENV` is `production`. Set `OTEL_EXPORTER_OTLP_ENDPOINT` to send traces, metrics and logs to a collector.

### Known limits

- A result can be checked for being possible, not for having been played. A modified client can wait for the length of a song and send a perfect score. [song-loop.md](song-loop.md#what-the-server-checks) lists the checks.
- If the reply to a purchase gets lost after the server sent it, the client offers to send it again, and that buys a second one. The client sends nothing that would tell the two apart.

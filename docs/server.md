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
- **Change balances through `Wallet`.** It writes each change to the `ledger` table with a reason.
- **Roll with `Dice`.** It uses a secure generator. Packs, cards from rewards and power ups are stored in the `rolls` table with their odds. Theme changes are not.
- **Pick error codes carefully.** Many leave a screen waiting forever. Use `refuse`, which sends `GameCode.Generic`, unless [cards.md](cards.md) or [shop.md](shop.md) says what another one does.
- **Never let a real purchase begin.** `shop/ShopCalls.ts` refuses all of them, and a test checks each one.

## Values we chose

The original server's values are lost, so these are ours:

| What                      | Value                                                                           | Where                      |
| ------------------------- | ------------------------------------------------------------------------------- | -------------------------- |
| New players get           | 300 diamonds, 10,000 RP, 20 headphones and a [+ +] deck                         | `players/SignUp.ts`        |
| Pack odds                 | 75 / 20 / 4.5 / 0.5%, 5% prism, 10% in limited packs of 10                      | `cards/odds.ts`            |
| RP for a song             | A formula from the client, about 200 to 500, and up to 80% more by league class | `songs/scoring.ts`         |
| Streak bonuses            | A missed day starts the streak again. Each bonus pays once a month              | `attendance/Attendance.ts` |
| Group and song of the day | From the date, the same for everyone                                            | `missions/Missions.ts`     |
| Limited packs             | 20% of the cards are from the theme, and at least one in a pack of 10           | The admin panel            |
| Diamonds for songs        | None until the admin panel publishes some                                       | The admin panel            |
| Mail                      | Kept for 30 days, or as long as an admin chose for a gift                       | `mail/Mailbox.ts`          |
| Play time rewards         | Only once that much time has passed since midnight in Korea                     | `attendance/Attendance.ts` |

**Play time is counted by the clock.** The server only knows when players log in, not how long they play. For new players, and for anyone who has not logged in for 30 days, the time counts from the first login of the day. Everyone else still has a session and could have been playing since midnight, so it counts from there.

`/odds` shows the pack odds. The "Drop Rate" button in the shop opens it.

## What the admin panel publishes

[The admin panel](admin.md) saves its decisions as one document, described in `packages/content/src/GameContent.ts`, and what players collect in tables. Each publication adds a row to `content_revisions` with a copy of both, and the newest one is live. The server reads it from the database, so it needs no restart, and several servers can run at once.

- `content/LiveContent.ts` finds the live revision, and the one that was live when a player logged in. A price must be the same in both, because the client takes the price it shows from its own copy of the balance.
- `content/LiveTables.ts` adds the revision to the tables that `assets` built. The version of a changed table changes too, so the game downloads it at its next start. Its address holds the number of the revision. An older one stays available for an hour after the next publication, for players who are still downloading it.
- **What players collect** is in the tables from `artists` to `song_files` in `packages/database/src/schema.ts`, which the panel edits. `catalog/seedCatalog.ts` fills them from the game's files at the first start, and publishes the original game as the first revision. The server never reads the tables that are being edited, only the copy (`packages/content/src/catalog.ts`).
- `packages/content/src/nextCatalog.ts` decides what of the draft can be published, and what has to wait.
- `content/catalogTables.ts` puts the copy into the game's tables. It compares it with the first revision, and leaves every row alone that is still the same. New things have numbers from 50,001 on. The game stores the numbers of songs and card edges in 16 bits, so those start at 30,001 and 1,001.
- **Nobody gets a card their game does not know**, because the game stops at one. It only downloads new tables when it starts. So packs draw from the cards that were published when the player logged in, and mail with new cards (`mail.revision_id`) stays hidden until the next login.
- **The same goes for songs.** Results, the league and the song of the day use the songs of the publication that the player logged in with, or of an earlier one.
- **Limited packs** are copies of the original offers in `rcs`, with new dates and prices. `catalog/originalReleases.ts` lists which offer sold which theme. Pale Blue Dot and new themes never had one, so the panel draws pictures for them.
- **Uploads** are in the tables `pictures` and `song_files`, and served below `/cdn/custom/`. None are deleted, because earlier publications still show them.
- Offers get codes from 10,000 on. They are never used twice, because the game keeps pictures under the code.

## Not included

- Events and passes. All of them ended before the game closed.
- Recommended offers, except the packs with limited cards.
- The superstar league and the arena, ads and their rewards, and gifts to friends.
- Gifts for new and returning players. Everyone gets the first deck and balances instead.
- Jump up tickets, headphone gifts in the league, and rewards for monthly and world records.
- World record seasons. There is one endless ranking for each song, and the "World Record" window says that it is not available, see [song-loop.md](song-loop.md#the-world-record-window).
- Statistics on the profile, which show zeros.
- The lobby tutorial.
- News. The lobby shows an empty white box in its place. `Promotion.getNewsData` could fill it with a banner.

## Configuration

`apps/server/.env.example` lists every setting except `NODE_ENV`. The server checks its settings and all tables when it starts, and stops if something is missing.

## Emails

Emails go through Amazon SES. For development, `compose.yaml` runs [floci](https://github.com/floci-io/floci), which stands in for SES, and Mailpit, which shows the emails at <http://localhost:8035>. The code is the same for both. Only `AWS_ENDPOINT_URL_SESV2` differs, and production leaves it out. Without `EMAIL_FROM`, emails are only written to the log.

A new SES account can only send to addresses it has verified, until Amazon lifts that limit.

## Database

`packages/database/src/schema.ts` describes the tables. After changing it, run `bun run db:generate` in `packages/database` and commit the new migration. The server applies migrations when it starts, one server at a time. `bun run db:migrate` does the same without starting it.

Every hour, `Cleanup.ts` deletes expired logins, codes and mail, missions and opened mail after 30 days, and guests who chose no nickname within 7 days.

## Tests

`bun run test` in `apps/server` needs the database from `docker compose up`. Each test file makes a database of its own there and deletes it afterwards, so locks and constraints behave as in production.

- **Replaced in tests:** the clock, emails (`Outbox`), password hashing, the settings and the game's files, for which `CatalogTest.ts` has a small set with round numbers.
- **Chance** decides as usual, unless a test loads the dice: `LoadedDice.next(0.5)` sets the next random numbers, and `LoadedDice.always(0)` all of them. The real odds still apply.
- **`replies.test.ts`** makes every call there is and compares the whole reply with the saved one, because the client can stop at a missing field. After a change on purpose, try it in the game first, then save the new replies with `bun run test -u`. A new call has to be added there.
- **`firstStart.test.ts`** fills a database from made-up game files.

## Running it for real

```bash
docker build -f apps/server/Dockerfile -t sslo-server .
```

- Mount the repository's `work` folder at `/content/work`. The image does not contain the game's files, because they are copyrighted.
- Serve HTTPS, either with `TLS_CERT_FILE` and `TLS_KEY_FILE` or with a proxy in front. Name the proxy's network in `TRUSTED_PROXIES`, or all players share one rate limit.
- `PUBLIC_URL` must be 27 characters or shorter, and the same one that `assets` and `patch` were run with.
- Read the terms and the privacy policy in `http/InfoPages.ts`. They say what the server stores, so change them together with it, and name someone to contact.
- `/health` answers 200 when the server and its database work, and 503 otherwise.
- One network can make 600 game calls a minute. [accounts.md](accounts.md) has the limits for signing in. Rate limits and short caches live in memory, so with several servers, each one counts for itself.
- Logs are JSON when `NODE_ENV` is `production`. Set `OTEL_EXPORTER_OTLP_ENDPOINT` to send traces, metrics and logs to a collector.

### Known limits

- A result can be checked for being possible, not for having been played. A modified client can wait for the length of a song and send a perfect score. [song-loop.md](song-loop.md#what-the-server-checks) lists the checks.
- If the reply to a purchase gets lost after the server sent it, the client offers to send it again, and that buys a second one. The client sends nothing that would tell the two apart.

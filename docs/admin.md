# The admin panel

`apps/admin` is a separate website for running the game. It uses TanStack Start and TanStack Query, set up like cosmo-web, and stock shadcn components on Base UI in the Mira style.

## What it controls

| Page         | What it does                                                                           |
| ------------ | -------------------------------------------------------------------------------------- |
| Schedule     | Puts limited themes on sale for some days                                              |
| Themes       | All limited themes: the 68 of the original game, and your own                          |
| Shop         | Prices, what is on sale, and the terms of limited packs                                |
| Song rewards | Diamonds for cleared songs and for the first three stars                               |
| Publish      | Shows what differs from the live game, and publishes or discards it                    |
| Players      | Finds players, shows what they own and what changed each balance, and sends them gifts |
| Gifts        | Sends a gift to everyone                                                               |
| Activity     | Lists what each admin did                                                              |

Schedule, Shop and Song rewards only change a draft, which all admins share. Until the first publication, the game stays as it was: no limited themes, and no diamonds for songs. The first draft suggests 5 diamonds for each of 10 songs a day, and 10 for three stars.

## Custom themes

A theme has a name, a group, a style for the card edges, and a normal and a prism card for each member. **Themes > New theme** makes one. Any picture works for a card, because the browser crops it to the size the game needs.

- Members without a picture get no card. Without a picture of its own, a prism card uses the normal one.
- Nobody sees the theme until it is on the schedule and published. The panel then also draws its pictures for the shop, from its first cards.
- **From then on it is final**, because players can own the cards. It can still leave the schedule and come back.
- The first publication of a theme makes every player download the game's texts again, about 9 MB.

The original themes are in the same tables. The game server copies them from the game's files when it first starts.

## Gifts

Gifts do not wait for a publication. They arrive at once and cannot be taken back.

## What happens after publishing

- **Song rewards** count from the next song. The diamonds wait in the mailbox, added up in one message, because the result screen can only hand out rhythm points.
- **Prices and limited packs** reach a player the next time they open the game, because the game loads its tables then. Someone who is still playing cannot buy a product whose price changed. The shop tells them that it has new offers.
- **All dates are Korean.** A theme starts at midnight in Korea, and is gone at midnight after its last day.

[server.md](server.md#what-the-admin-panel-publishes) explains how it works.

## Who can sign in

Members sign in with the ID and password they use in the game, if their `is_admin` flag is set. Guests have no password, so they cannot be admins.

```bash
cd apps/admin
bun run admin <ID>
bun run admin <ID> off
```

- Only this script changes the flag. The panel itself cannot make anyone an admin.
- Taking the flag away locks an admin out at once, because every request looks at it.
- A login lasts 12 hours. It is separate from logins to the game, and ends when the password is reset.
- Wrong passwords count together with the ones entered in the game: 20 in 15 minutes from one network for one ID.

## Running it

```bash
bun run dev
```

This starts the game server and the admin panel, at <http://localhost:3100>. The panel reads `apps/server/.env`. It needs a database that the game server has migrated, and the same `work` folder for names and card pictures.

`bun run build` and `bun run start` in `apps/admin` run it for real. Set `DATABASE_URL`, and `CONTENT_ROOT`, `HOST` and `PORT` if the defaults do not fit. It has to be reached through HTTPS, because browsers only store its cookie then.

Every request behind a proxy seems to come from the proxy, so wrong passwords of all admins count together there.

## How it is built

- `lib/functions` holds the server functions, which the browser calls like normal ones. Each one except signing in and out uses `adminMiddleware`. Hiding a page is not enough, because anyone can call the function behind it.
- `lib/server` never reaches the browser. `run` in `runtime.server.ts` runs an Effect with the shared services.
- `lib/queries` holds what the pages read, through TanStack Query.
- `ContentEditor` holds the draft. Every change locks it first, so two admins cannot undo each other. `ActivityLog` writes down each change in the same transaction.
- `components/ui` comes from shadcn. Add more with `bunx --bun shadcn add <name>` in `apps/admin`.
- `main.ts` is the production server. It adds the security headers, so a file from another website has to be allowed there.

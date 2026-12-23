# The admin panel

`apps/admin` is a separate website for running the game. It uses TanStack Start, TanStack Query and shadcn components on Base UI, set up like cosmo-web.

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

This starts the game server and the admin panel, at <http://localhost:3100>. The panel reads `apps/server/.env`, and needs a database that the game server has migrated.

`bun run build` and `bun run start` in `apps/admin` run it for real. Set `DATABASE_URL`, and `HOST` and `PORT` if the defaults do not fit. It has to be reached through HTTPS, because browsers only store its cookie then.

Every request behind a proxy seems to come from the proxy, so wrong passwords of all admins count together there.

## How it is built

- `lib/functions` holds the server functions, which the browser calls like normal ones. Each one except signing in and out uses `adminMiddleware`. Hiding a page is not enough, because anyone can call the function behind it.
- `lib/server` never reaches the browser. `run` in `runtime.server.ts` runs an Effect with the shared services.
- `lib/queries` holds what the pages read, through TanStack Query.
- `components/ui` comes from shadcn. Add more with `bunx --bun shadcn add <name>` in `apps/admin`.
- `main.ts` is the production server. It adds the security headers, so a file from another website has to be allowed there.

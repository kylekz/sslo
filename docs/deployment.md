# Running it for real

How to put the server and the admin panel on a computer of your own, such as a rented VPS. `docker-compose.yml` starts the same containers as in development. Only the values in `.env` differ.

All of this was tried on December 24, 2026 on a Mac, with a made-up domain and a certificate of its own, and the Android game went through HTTPS. The iPhone works with [a server on the same computer](#next-to-development-on-the-same-computer), over Tailscale. **Not tried yet:** a real VPS, a real domain, and the iPhone over HTTPS.

**Running the game for the public needs permission from the owners of its music and artwork.** A host can take the server down without it.

## What runs

| Service            | What it does                                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------------------------ |
| `postgres`         | All data, also what admins upload: pictures, songs and beatmaps                                              |
| `server`           | The game server                                                                                              |
| `admin`            | The admin panel                                                                                              |
| `caddy`            | Passes requests on, by the addresses in `PUBLIC_URL` and `ADMIN_URL`. Gets certificates for those with https |
| `backup`           | Writes a dump of the database to a folder in `backups/` every day, and keeps 14 of them                      |
| `floci`, `mailpit` | A stand-in for Amazon SES and its inbox. **Only with `AWS_ENDPOINT_URL_SESV2`**, so not in production        |

**The original game's files** are neither in the repository nor in the database: about 1.4 GB in `work/cdn`, `work/catalog` and `content/dump/files`. They are mounted, read-only, and only change when you run `sslo build tables`. The same goes for our own pictures and music in `content/seed`, about 80 MB, which only a new database needs.

## Before you start

- **A server** with Docker and about 10 GB of free space. Each new player downloads about 480 MB, so look at what traffic costs.
- **Two addresses** that lead to it, one for the game and one for the panel. Create only A records, no AAAA: Docker hides the real address of IPv6 visitors, so all of them would share one [limit](accounts.md#limits).
- **The game's address can have 27 characters**, with `https://`, so 19 for the domain. It is part of the patched game and its tables. A new one means a new build for every player.
- **Ports 80 and 443** open to everyone. Nothing else needs to be. Docker also opens 8080 and 3100, for addresses with a port, but nothing answers there.
- **Amazon SES** with a verified sender, and access to send to anyone. Without `EMAIL_FROM`, nobody can create an ID, because the codes only go to the log.

## First time

1. On your own computer, build the tables and the games with the final address:

   ```bash
   export PUBLIC_URL=https://play.example.com   # instead of the one in your .env, for this terminal
   sslo build tables android iphone
   ```

2. Copy the code and the game's files to the server. The first command only takes what is in git, so no passwords:

   ```bash
   git ls-files -z | rsync -a --from0 --files-from=- . you@server:/srv/sslo/
   rsync -aR --delete work/cdn work/catalog content/dump/files content/seed you@server:/srv/sslo/
   ```

3. On the server, make `.env` from `.env.example`, and let nobody else read it (`chmod 600 .env`):

   | Setting                                 | Value                                                                                                                |
   | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
   | `SSLO_AES_KEY`                          | The one from the `.env` on your computer                                                                             |
   | `POSTGRES_PASSWORD`                     | `openssl rand -hex 24`. Later changes have no effect                                                                 |
   | `PUBLIC_URL`                            | The address from step 1                                                                                              |
   | `ADMIN_URL`                             | The address of the panel, such as `https://admin.example.com`                                                        |
   | `HOST`                                  | `0.0.0.0`, so that everyone can connect                                                                              |
   | `SEED`                                  | `custom` for the original game and all our albums, `retail` for only the original one. Choose before the first start |
   | `EMAIL_FROM`, `AWS_REGION`, `AWS_…KEY…` | From Amazon SES                                                                                                      |
   | `AWS_ENDPOINT_URL_SESV2`                | Remove the line. Then emails go to Amazon, and the stand-in does not start                                           |

4. Start everything. The first start creates the database and fills it from the [seeds](server.md#the-seeds):

   ```bash
   docker compose up -d --build --wait
   ```

5. Create an ID in the game, and make it an admin:

   ```bash
   docker compose exec admin bun scripts/set-admin.ts <ID>
   ```

**Done when** `https://<game>/health` says `ok`, you can sign in to the panel, and there is a file in `backups/sslo/`.

Read the terms and the privacy policy (`apps/server/src/http/InfoPages.ts`) before you let others in. They say what the server stores, so change them together with it, and name someone to contact.

## New content

Admins can do everything in the panel. A new database has all albums that are in the custom seed. To bring in whole albums from `custom/` later, use `sslo album add` on your own computer, with the server's database through a tunnel. Only this computer has the songs.

```bash
ssh -N -L 5450:127.0.0.1:5442 you@server                                      # leave it open
export DATABASE_URL=postgres://sslo:<POSTGRES_PASSWORD>@127.0.0.1:5450/sslo   # in another terminal
sslo album add <folder> <folder> --publish
```

It prints the database it writes to. This needs the same version of the code on both sides.

## Updates

Copy the code again, as in step 2, then on the server:

```bash
docker compose up -d --build --wait
```

- The server upgrades the database when it starts. Migrations only add things, so an older version still works with it.
- The game cannot reach the server for a few seconds. A song goes on, because only its result needs the server.
- Content that a server already has only changes in the panel. A [new kind of content](server.md#a-new-kind-of-content) fills its empty tables from the seeds and waits for the next publication. With `SEED=custom`, copy `content/seed` first.
- After `sslo build tables`, copy the files again and run `docker compose restart server admin`.

## Backups

Each file in `backups/sslo/` has all players and everything made in the panel. The folder has the name of the Compose project. **Copy them to another computer,** because they are on the same disk as the database.

To go back to one:

```bash
docker compose stop server admin
docker compose exec backup pg_restore --clean --if-exists --exit-on-error --dbname=sslo /backups/<file>
docker compose start server admin
```

Players who played after the backup lose that progress.

## When something is wrong

- `docker compose ps` shows what runs, and `docker compose logs -f server` what the server says, as JSON.
- **No certificate:** `docker compose logs caddy`. The domain has to lead to this server, and port 80 has to be open.
- **The server does not start:** it says which setting or file is missing.

## Next to development, on the same computer

A second copy with its own containers, database, tables and games, such as one for yourself over [Tailscale](https://tailscale.com). `sslo --prod` in front of any command uses its settings, which are in `.env.prod` instead of `.env`.

1. Copy `.env.example` to `.env.prod`, let nobody else read it (`chmod 600 .env.prod`), and change these:

   | Setting                                     | Value                                                                                                            |
   | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
   | `SSLO_AES_KEY`                              | The one from `.env`                                                                                              |
   | `POSTGRES_PASSWORD`                         | `openssl rand -hex 24`                                                                                           |
   | `HOST`                                      | This computer's address on Tailscale, `100.x.y.z`. Development keeps `127.0.0.1`, so both can use the same ports |
   | `PUBLIC_URL`, `ADMIN_URL`                   | `http://100.x.y.z:8080` and `http://100.x.y.z:3100`                                                              |
   | `COMPOSE_PROJECT_NAME`, `GAME_FILES`        | `sslo-prod` and `./work/prod`                                                                                    |
   | `SEED`                                      | `custom`, to start with all our albums                                                                           |
   | `POSTGRES_PORT`, `SES_PORT`, `MAILPIT_PORT` | `5443`, `4577` and `8036`. The first two are also part of `DATABASE_URL` and `AWS_ENDPOINT_URL_SESV2`            |

2. Build and start it:

   ```bash
   sslo --prod build tables iphone      # or android
   sslo --prod up
   ```

3. Create an ID in the game. The code arrives at <http://localhost:8036>. Then make it an admin with `sslo --prod admin <ID>`.
4. Bring in albums that are not in the custom seed yet: `sslo --prod album add <folder> <folder> --publish`.

- **After changing the code,** nothing happens to this copy until the next `sslo --prod up`.
- `http://` is fine here, because Tailscale encrypts everything between your devices. Do not use it on the internet.
- **The computer has to be awake, with Tailscale and Docker running.**
- `sslo --prod compose -- logs -f server` shows what the server says, and `sslo --prod compose -- down` stops everything. With `--volumes`, that also deletes the database.

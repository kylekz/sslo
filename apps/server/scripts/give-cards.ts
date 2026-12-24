/**
 * Gives a player every card of a theme, to look at them in the game: bun run give:cards <nickname> <theme>
 * The player gets them at the next login.
 */
import { BunCrypto, BunServices } from "@effect/platform-bun";
import { AuthLayer, PasswordHashing } from "@sslo/auth/layer";
import { themesIn } from "@sslo/content/catalog";
import { Database } from "@sslo/database/Database";
import { players } from "@sslo/database/schema";
import { eq, sql } from "drizzle-orm";
import { Effect, Layer } from "effect";
import { RateLimiter } from "effect/persistence";
import { AppConfig } from "../src/AppConfig.ts";
import { Cards } from "../src/cards/Cards.ts";
import { GRADE } from "../src/cards/grades.ts";
import { Catalog } from "../src/catalog/Catalog.ts";
import { LiveContent } from "../src/content/LiveContent.ts";
import { GameServicesLive } from "../src/GameServices.ts";
import { EmailSender } from "../src/identity/EmailSender.ts";

const [nickname, name] = process.argv.slice(2);
if (nickname === undefined || name === undefined) {
  console.error('Usage: bun run give:cards <nickname> "<theme>"');
  process.exit(1);
}

/** Normal cards get one grade each, so that the borders of all of them can be seen. */
const GRADES = [GRADE.R, GRADE.S, GRADE.A, GRADE.B, GRADE.C];

const giveCards = Effect.gen(function* () {
  const { db } = yield* Database;
  const [player] = yield* db
    .select({ id: players.id })
    .from(players)
    .where(eq(sql`lower(${players.nickname})`, nickname.toLowerCase()));
  if (player === undefined) return `There is no player called ${nickname}.`;
  const { catalog } = yield* (yield* LiveContent).current;
  const theme = themesIn(catalog).find((candidate) => candidate.name === name);
  if (theme === undefined) return `No theme called ${name} is published.`;
  const given = yield* (yield* Cards).create(
    player.id,
    theme.cards.map(({ code }, index) => ({
      cardCode: code,
      grade: GRADES[index % GRADES.length] ?? GRADE.R,
      level: 1,
    })),
  );
  return `${nickname} gets ${given.length} cards of ${name} at the next login.`;
});

const Services = GameServicesLive.pipe(
  Layer.provide([Catalog.layer, EmailSender.layer]),
  Layer.provide(AuthLayer),
  Layer.provide([
    PasswordHashing,
    RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
  ]),
  Layer.provideMerge(
    Layer.mergeAll(Database.layer, BunCrypto.layer, BunServices.layer, AppConfig.layer),
  ),
);

console.warn(await Effect.runPromise(Effect.provide(giveCards, Services)));

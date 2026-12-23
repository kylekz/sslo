import {
  GameContent,
  ORIGINAL_CONTENT,
  type ProductKey,
  type ProductTerms,
  termsOf,
} from "@sslo/content/GameContent";
import { packOffers } from "@sslo/content/offers";
import { Database } from "@sslo/database/Database";
import { contentRevisions } from "@sslo/database/schema";
import { desc, eq, lte } from "drizzle-orm";
import { Context, DateTime, Effect, Layer, Schema } from "effect";
import { CurrentPlayer } from "../game/GameCall.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import { CustomThemes } from "../themes/CustomThemes.ts";

export type Revision = {
  /** Zero until something is published. */
  readonly id: number;
  readonly publishedAt: number;
  readonly content: GameContent;
};

const NOTHING_PUBLISHED: Revision = { id: 0, publishedAt: 0, content: ORIGINAL_CONTENT };

const unavailable = (reason: string) =>
  new GameError({ code: GameCode.ProductUnavailable, reason });

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const customThemes = yield* CustomThemes;

  /** Revisions never change, so each one is only read once. */
  const known = new Map<number, Revision>();

  const find = Effect.fn("LiveContent.find")(function* (id: number) {
    const found = known.get(id);
    if (found !== undefined) return found;
    const [row] = yield* db.select().from(contentRevisions).where(eq(contentRevisions.id, id));
    if (row === undefined) return undefined;
    const content = yield* Schema.decodeUnknownEffect(GameContent)(row.content);
    const revision = { id, publishedAt: row.publishedAt.getTime(), content };
    known.set(id, revision);
    // It may have brought new cards
    yield* customThemes.load();
    return revision;
  }, Effect.orDie);

  const at = Effect.fn("LiveContent.at")(function* (time: Date) {
    const [newest] = yield* db
      .select({ id: contentRevisions.id })
      .from(contentRevisions)
      .where(lte(contentRevisions.publishedAt, time))
      .orderBy(desc(contentRevisions.id))
      .limit(1)
      .pipe(Effect.orDie);
    return (newest && (yield* find(newest.id))) ?? NOTHING_PUBLISHED;
  });

  const current = Effect.flatMap(DateTime.now, (now) => at(DateTime.toDateUtc(now)));

  /**
   * Reads something from what is live now and from what was live when the player logged in. The client keeps showing
   * the prices it downloaded then, and takes them from its own copy of the balance.
   */
  const nowAndAtLogin = Effect.fnUntraced(function* <A>(read: (content: GameContent) => A) {
    const { loggedInAt } = yield* CurrentPlayer;
    return [read((yield* current).content), read((yield* at(loggedInAt)).content)] as const;
  });

  /** The price of a product. Fails if it is not on sale, or if the player still sees another price. */
  const priceOf = Effect.fn("LiveContent.priceOf")(function* (
    key: ProductKey,
    original: ProductTerms,
  ) {
    const [now, shown] = yield* nowAndAtLogin((content) => termsOf(content, key, original));
    if (now.isOnSale && now.price === shown.price) return now.price;
    return yield* unavailable(`${key.kind} ${key.code} is not on sale at ${shown.price}`);
  });

  /** A pack with limited cards, under the same conditions. */
  const findOffer = Effect.fn("LiveContent.findOffer")(function* (code: number) {
    const [now, shown] = yield* nowAndAtLogin((content) =>
      packOffers(content).find((offer) => offer.code === code),
    );
    const time = yield* DateTime.now;
    const isOpen =
      now !== undefined &&
      time.epochMilliseconds >= now.startsAt &&
      time.epochMilliseconds < now.endsAt;
    if (isOpen && now.price === shown?.price) return now;
    return yield* unavailable(`limited pack ${code} is not on sale`);
  });

  return { current, find, priceOf, findOffer };
});

/** What the admin panel published. Several servers can run at once, because it is read from the database. */
export class LiveContent extends Context.Service<LiveContent, Effect.Success<typeof make>>()(
  "@sslo/server/content/LiveContent",
) {
  static readonly layer = Layer.effect(LiveContent, make);
}

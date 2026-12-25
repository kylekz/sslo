import { GameCatalog, themesIn } from "@sslo/content/catalog";
import { GameContent, type ProductKey, termsOf } from "@sslo/content/GameContent";
import { packOffers } from "@sslo/content/offers";
import type { CardPool } from "@sslo/content/prizes";
import { isOnSaleAt } from "@sslo/content/storeItems";
import { Database } from "@sslo/database/Database";
import { contentRevisions } from "@sslo/database/schema";
import { asc, desc, eq, gte, lte, type SQL } from "drizzle-orm";
import { Context, DateTime, Duration, Effect, Equal, Layer, Schedule, Schema } from "effect";
import { poolFilter } from "../cards/pools.ts";
import { Catalog } from "../catalog/Catalog.ts";
import { CurrentPlayer } from "../game/CurrentPlayer.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import { type LiveSong, liveSongs } from "../songs/liveSongs.ts";

export type Revision = {
  readonly id: number;
  readonly publishedAt: number;
  readonly content: GameContent;
  readonly catalog: GameCatalog;
  readonly songs: ReadonlyMap<number, LiveSong>;
};

/** Long enough to finish a download that began just before the next publication. */
const DOWNLOAD_TIME = Duration.hours(1);

/** What the game's own tables say about regular and limited cards. */
export const cardOdds = (isLimited: boolean) =>
  isLimited ? { percentage: 0, themePercentage: 0 } : { percentage: 1, themePercentage: 20 };

/** Something in the shop for some time, or always without a date. */
type Sale<Terms> = {
  /** What the player agrees to, such as the price. */
  readonly terms: Terms;
  readonly startsAt: string | null;
  readonly endsAt: string | null;
};

const unavailable = (reason: string) =>
  new GameError({ code: GameCode.ProductUnavailable, reason });

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const { cards, themes, songs, songLengths } = yield* Catalog;
  /** The songs in the game's files, before any publication. */
  const originalSongs = new Map(songs);

  /** Revisions never change, so each one is only read once. */
  const known = new Map<number, Revision>();

  /** The number of the publication this server plays by. */
  let applied = 0;

  /** Players can own every card of the newest publication. Only power-up cards are not in it. */
  const apply = ({ id, catalog, songs: published }: Revision) => {
    if (id <= applied) return;
    applied = id;
    for (const { code, intensifyPercentage } of cards.values())
      if (intensifyPercentage === 0) cards.delete(code);
    for (const { isLimited, themes: released } of catalog.releases) {
      const { percentage, themePercentage } = cardOdds(isLimited);
      for (const theme of released) {
        themes.set(theme.code, { code: theme.code, themePercentage });
        for (const { code, member, isPrism } of theme.cards) {
          cards.set(code, {
            code,
            groupID: theme.group,
            artistID: member,
            theme: theme.code,
            type: isPrism ? 1 : 0,
            percentage,
            intensifyPercentage: 0,
          });
        }
      }
    }
    for (const [code, song] of published) songs.set(code, song);
  };

  const find = Effect.fn("LiveContent.find")(function* (id: number) {
    const found = known.get(id);
    if (found !== undefined) return found;
    const [row] = yield* db.select().from(contentRevisions).where(eq(contentRevisions.id, id));
    if (row === undefined) return undefined;
    const catalog = yield* Schema.decodeUnknownEffect(GameCatalog)(row.catalog);
    const revision = {
      id,
      publishedAt: row.publishedAt.getTime(),
      content: yield* Schema.decodeUnknownEffect(GameContent)(row.content),
      catalog,
      songs: liveSongs(catalog, originalSongs, songLengths),
    };
    known.set(id, revision);
    apply(revision);
    return revision;
  }, Effect.orDie);

  /** Whether this publication is live, or was until a moment ago, so that players may still be downloading it. */
  const isRecent = Effect.fn("LiveContent.isRecent")(function* (id: number) {
    const [found, next] = yield* db
      .select({ id: contentRevisions.id, publishedAt: contentRevisions.publishedAt })
      .from(contentRevisions)
      .where(gte(contentRevisions.id, id))
      .orderBy(asc(contentRevisions.id))
      .limit(2)
      .pipe(Effect.orDie);
    if (found?.id !== id) return false;
    const oldest = DateTime.subtractDuration(yield* DateTime.now, DOWNLOAD_TIME);
    return next === undefined || next.publishedAt.getTime() >= oldest.epochMilliseconds;
  });

  const first = Effect.fnUntraced(function* (order: SQL, where?: SQL) {
    const [row] = yield* db
      .select({ id: contentRevisions.id })
      .from(contentRevisions)
      .where(where)
      .orderBy(order)
      .limit(1)
      .pipe(Effect.orDie);
    const revision = row && (yield* find(row.id));
    // The server publishes the original game when it starts for the first time
    return revision ?? (yield* Effect.die("nothing is published"));
  });

  const at = Effect.fn("LiveContent.at")((time: Date) =>
    first(desc(contentRevisions.id), lte(contentRevisions.publishedAt, time)),
  );

  const current = Effect.flatMap(DateTime.nowAsDate, at);

  // Players can own cards of every publication, so the server has to know them before it takes calls
  yield* current;

  /** The game as it was before the first change. */
  const original = yield* first(asc(contentRevisions.id));

  /** What was live when the player logged in, which is what their game knows until the next login. */
  const atLogin = Effect.flatMap(CurrentPlayer, ({ loggedInAt }) => at(loggedInAt));

  /**
   * Reads something from what is live now and from what was live when the player logged in. The client keeps showing
   * the prices it downloaded then, and takes them from its own copy of the balance.
   */
  const nowAndAtLogin = Effect.fnUntraced(function* <A>(read: (content: GameContent) => A) {
    return [read((yield* current).content), read((yield* atLogin).content)] as const;
  });

  /**
   * The cards that the player's game knows. It only downloads new ones when it starts, so nobody may get one that came
   * out after they logged in.
   */
  const knownCards = Effect.map(atLogin, ({ catalog }) => {
    const codes = new Set(
      themesIn(catalog).flatMap((theme) => theme.cards.map(({ code }) => code)),
    );
    return [...cards.values()].filter(({ code }) => codes.has(code));
  });

  /** The ones among them that a prize can hold. */
  const cardsIn = Effect.fn("LiveContent.cardsIn")(function* (pool: CardPool) {
    const { content } = yield* current;
    const { catalog } = yield* atLogin;
    const { epochMilliseconds } = yield* DateTime.now;
    const isInPool = poolFilter(pool, catalog, content.themes, epochMilliseconds);
    return (yield* knownCards).filter(isInPool);
  });

  /**
   * The songs that the player's game knows, with the notes it counts. A chart that was corrected since has other
   * numbers, and the league screen never opens if it gets a song that is not there.
   */
  const knownSongs = Effect.map(atLogin, (revision) => revision.songs);

  /** What was live at some moment, but never something that the player's game does not know. */
  const knownAt = Effect.fn("LiveContent.knownAt")(function* (moment: Date) {
    const { loggedInAt } = yield* CurrentPlayer;
    const time = Math.min(loggedInAt.getTime(), moment.getTime());
    return yield* at(new Date(Math.max(original.publishedAt, time)));
  });

  /**
   * What a product costs, given its price in the game's own table. Fails if it is not on sale, or if the player still
   * sees another price.
   */
  const priceOf = Effect.fn("LiveContent.priceOf")(function* (key: ProductKey, price: number) {
    const [now, shown] = yield* nowAndAtLogin((content) =>
      termsOf(content, key, { price, isOnSale: true }),
    );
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

  /** The terms of something in the catalog, under the same conditions. */
  const findSale = Effect.fn("LiveContent.findSale")(function* <Terms>(
    name: string,
    read: (catalog: GameCatalog) => Sale<Terms> | undefined,
  ) {
    const now = read((yield* current).catalog);
    const shown = read((yield* atLogin).catalog);
    const { epochMilliseconds } = yield* DateTime.now;
    if (
      now !== undefined &&
      isOnSaleAt(now, epochMilliseconds) &&
      Equal.equals(now.terms, shown?.terms)
    )
      return now.terms;
    return yield* unavailable(`${name} is not on sale, or changed since the login`);
  });

  return {
    at,
    current,
    atLogin,
    original,
    find,
    isRecent,
    knownCards,
    cardsIn,
    knownSongs,
    knownAt,
    priceOf,
    findOffer,
    findSale,
  };
});

/** What the admin panel published. Several servers can run at once, because it is read from the database. */
export class LiveContent extends Context.Service<LiveContent, Effect.Success<typeof make>>()(
  "@sslo/server/content/LiveContent",
) {
  static readonly layer = Layer.effect(LiveContent, make);

  /**
   * Another server may have been the first to notice a publication. Players need longer than this to download it and
   * log in, so every server knows a card before anyone can own it.
   */
  static readonly refresh = Layer.effectDiscard(
    Effect.gen(function* () {
      const { current } = yield* LiveContent;
      yield* Effect.forkScoped(current.pipe(Effect.repeat(Schedule.spaced("5 seconds"))));
    }),
  );
}

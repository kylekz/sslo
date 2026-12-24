import { GameCatalog, themesIn } from "@sslo/content/catalog";
import {
  GameContent,
  type ProductKey,
  type ProductTerms,
  termsOf,
} from "@sslo/content/GameContent";
import { packOffers } from "@sslo/content/offers";
import { Database } from "@sslo/database/Database";
import { contentRevisions } from "@sslo/database/schema";
import { asc, desc, eq, gte, lte, type SQL } from "drizzle-orm";
import { Context, DateTime, Duration, Effect, Layer, Schedule, Schema } from "effect";
import { Catalog } from "../catalog/Catalog.ts";
import { CurrentPlayer } from "../game/GameCall.ts";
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
export const CARD_KINDS = {
  regular: { percentage: 1, themePercentage: 20 },
  limited: { percentage: 0, themePercentage: 0 },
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
      const { percentage, themePercentage } = CARD_KINDS[isLimited ? "limited" : "regular"];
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

  /** The game as it was before the first change. */
  const original = first(asc(contentRevisions.id));

  const current = Effect.flatMap(DateTime.now, (now) => at(DateTime.toDateUtc(now)));

  /**
   * Reads something from what is live now and from what was live when the player logged in. The client keeps showing
   * the prices it downloaded then, and takes them from its own copy of the balance.
   */
  const nowAndAtLogin = Effect.fnUntraced(function* <A>(read: (content: GameContent) => A) {
    const { loggedInAt } = yield* CurrentPlayer;
    return [read((yield* current).content), read((yield* at(loggedInAt)).content)] as const;
  });

  /**
   * The cards that the player's game knows. It only downloads new ones when it starts, so nobody may get one that came
   * out after they logged in.
   */
  const knownCards = Effect.gen(function* () {
    const { loggedInAt } = yield* CurrentPlayer;
    const { catalog } = yield* at(loggedInAt);
    return new Set(themesIn(catalog).flatMap((theme) => theme.cards.map(({ code }) => code)));
  });

  /**
   * The songs that the player's game knows, with the notes it counts. A chart that was corrected since has other
   * numbers, and the league screen never opens if it gets a song that is not there.
   */
  const knownSongs = Effect.gen(function* () {
    const { loggedInAt } = yield* CurrentPlayer;
    return (yield* at(loggedInAt)).songs;
  });

  /** The songs there were at some moment, but never one that the player's game does not know. */
  const songsAt = Effect.fn("LiveContent.songsAt")(function* (moment: Date) {
    const { loggedInAt } = yield* CurrentPlayer;
    const { publishedAt } = yield* original;
    const time = Math.min(loggedInAt.getTime(), moment.getTime());
    return (yield* at(new Date(Math.max(publishedAt, time)))).songs;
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

  // Players can own cards of every publication, so the server has to know them before it takes calls
  yield* current;
  return { current, original, find, isRecent, knownCards, knownSongs, songsAt, priceOf, findOffer };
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

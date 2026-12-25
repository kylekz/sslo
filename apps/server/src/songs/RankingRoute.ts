import { themesIn } from "@sslo/content/catalog";
import { Cache, DateTime, Effect, Layer, Schema } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";
import { leaderView } from "../cards/Cards.ts";
import { Catalog } from "../catalog/Catalog.ts";
import { LiveContent } from "../content/LiveContent.ts";
import { deckView } from "./scoring.ts";
import type { Months } from "./Songs.ts";
import { NO_SEASON, WorldRecords } from "./WorldRecords.ts";

/** Enough for the songs of one evening. */
const KEPT_RANKINGS = 500;

/** The game stops at a card it does not know, and hardly anybody has it open for longer than this. */
const TIME_TO_LEARN_CARDS = { days: 1 };

const Path = Schema.Struct({
  season: Schema.FiniteFromString.check(Schema.isInt()),
  song: Schema.FiniteFromString.check(Schema.isInt()),
  /** The first is for the window "World Record", and the other one for the start of a song. */
  file: Schema.Literals(["latest.json", "latest_first.json"]),
});

const NOT_FOUND = HttpServerResponse.empty({ status: 404 });

/** The client fetches the ranking twice for every song it starts, so players share an answer for a moment. */
export const RankingRoute = HttpRouter.use(
  Effect.fnUntraced(function* (router) {
    const records = yield* WorldRecords;
    const live = yield* LiveContent;
    const { songs: known } = yield* Catalog;

    const cardsEveryoneKnows = Effect.gen(function* () {
      const { epochMilliseconds } = DateTime.subtractDuration(
        yield* DateTime.now,
        TIME_TO_LEARN_CARDS,
      );
      const time = Math.max(live.original.publishedAt, epochMilliseconds);
      const { catalog } = yield* live.at(new Date(time));
      return new Set(themesIn(catalog).flatMap(({ cards }) => cards.map(({ code }) => code)));
    });

    const rankings = yield* Cache.make({
      capacity: KEPT_RANKINGS,
      timeToLive: "15 seconds",
      lookup: Effect.fnUntraced(function* (key: { song: number; months: Months | undefined }) {
        const isKnown = yield* cardsEveryoneKnows;
        return (yield* records.ranking(key.song, key.months)).map(
          ({ player, leader, score, deck, updatedAt }) => ({
            objectID: player.id,
            specialUserCode: 0,
            nickname: player.nickname,
            profileImage: player.profilePicture,
            leaderCard: leaderView(leader),
            cards: deckView(deck.filter(({ cardCode }) => isKnown.has(cardCode))),
            highscore: score,
            updatedAt: updatedAt.getTime(),
          }),
        );
      }),
    });

    yield* router.add(
      "GET",
      "/ranking/:season/:song/:file",
      Effect.gen(function* () {
        const { season: code, song, file } = yield* HttpRouter.schemaPathParams(Path);
        const season = (yield* records.begun).find((begun) => begun.code === code);
        // Without a season, the client still looks for its dates in the window, and would load forever
        const isAnswered = season !== undefined || (code === NO_SEASON && file !== "latest.json");
        return known.has(song) && isAnswered
          ? HttpServerResponse.jsonUnsafe(
              yield* Cache.get(rankings, { song, months: season?.months }),
            )
          : NOT_FOUND;
      }).pipe(Effect.catchTag("SchemaError", () => Effect.succeed(NOT_FOUND))),
    );
  }),
).pipe(Layer.provide(HttpRouter.disableLogger));

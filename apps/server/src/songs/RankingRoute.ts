import { Cache, Effect, Layer, Schema } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";
import { Cards } from "../cards/Cards.ts";
import { Catalog } from "../catalog/Catalog.ts";
import { deckView } from "./scoring.ts";
import { Songs } from "./Songs.ts";

/** The number of the season is always -1, because the ones the game had have ended. */
const Path = Schema.Struct({
  season: Schema.Literal("-1"),
  song: Schema.FiniteFromString.check(Schema.isInt()),
});

/** The client fetches the ranking twice for every song it starts, so players share an answer for a moment. */
export const RankingRoute = HttpRouter.use(
  Effect.fnUntraced(function* (router) {
    const songs = yield* Songs;
    const { leaderView } = yield* Cards;
    const { songs: known } = yield* Catalog;
    const rankings = yield* Cache.make({
      capacity: known.size,
      timeToLive: "15 seconds",
      lookup: (song: number) =>
        Effect.map(songs.ranking(song), (rows) =>
          rows.map(({ player, leader, score, deck, updatedAt }) => ({
            objectID: player.id,
            specialUserCode: 0,
            nickname: player.nickname,
            profileImage: player.profilePicture,
            leaderCard: leaderView(leader),
            cards: deckView(deck),
            highscore: score,
            updatedAt: updatedAt.getTime(),
          })),
        ),
    });

    yield* router.add(
      "GET",
      "/ranking/:season/:song/latest_first.json",
      Effect.gen(function* () {
        const { song } = yield* HttpRouter.schemaPathParams(Path);
        if (!known.has(song)) return HttpServerResponse.empty({ status: 404 });
        return HttpServerResponse.jsonUnsafe(yield* Cache.get(rankings, song));
      }).pipe(
        Effect.catchTag("SchemaError", () =>
          Effect.succeed(HttpServerResponse.empty({ status: 404 })),
        ),
      ),
    );
  }),
).pipe(Layer.provide(HttpRouter.disableLogger));

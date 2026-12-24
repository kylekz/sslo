/** Finds out which song the game has just started, and how it went. The server writes both down anyway. */
import { GameCatalog } from "@sslo/content/catalog";
import { songFileName } from "@sslo/content/songFiles";
import { Database } from "@sslo/database/Database";
import { contentRevisions, plays, sessions, songFiles } from "@sslo/database/schema";
import type { Difficulty } from "@sslo/database/types";
import { and, desc, eq, gt, isNotNull, lte } from "drizzle-orm";
import { Duration, Effect, Option, Schedule, Schema } from "effect";

export const LEVEL_NAMES = {
  0: "easy",
  1: "normal",
  2: "hard",
} as const satisfies Record<Difficulty, string>;

export interface StartedSong {
  readonly code: number;
  readonly name: string;
  readonly level: (typeof LEVEL_NAMES)[Difficulty];
  /** Undefined for songs that are still as in the game's own files. */
  readonly beatmap: Uint8Array | undefined;
}

interface Steps {
  /** Starts a song in the game. */
  readonly start: () => Promise<void>;
  /** Plays it to the end. */
  readonly play: (song: StartedSong) => Promise<void>;
}

/** The first time, the game downloads the song before it tells the server. */
const TIME_TO_START = Duration.minutes(2);
/** The result comes after the last note has faded out. */
const TIME_TO_FINISH = Duration.seconds(30);

/** Asks again until there is an answer. */
const waitFor = <A, E, R>(
  question: Effect.Effect<A | undefined, E, R>,
  limit: Duration.Duration,
  problem: string,
) =>
  question.pipe(
    Effect.repeat({
      schedule: Schedule.spaced("100 millis"),
      until: (answer) => answer !== undefined,
    }),
    Effect.timeoutOption(limit),
    Effect.flatMap((answer) =>
      Option.isSome(answer) && answer.value !== undefined
        ? Effect.succeed(answer.value)
        : Effect.fail(new Error(problem)),
    ),
  );

/** The beatmap as the player's game has it, which only looks for new content when it starts. */
const beatmapOf = Effect.fnUntraced(function* (
  songCode: number,
  difficulty: Difficulty,
  loggedInAt: Date,
) {
  const { db } = yield* Database;
  const [revision] = yield* db
    .select({ catalog: contentRevisions.catalog })
    .from(contentRevisions)
    .where(lte(contentRevisions.publishedAt, loggedInAt))
    .orderBy(desc(contentRevisions.id))
    .limit(1);
  const { songs } = yield* Schema.decodeUnknownEffect(GameCatalog)(revision?.catalog);
  const song = songs.find(({ code }) => code === songCode);
  const level = LEVEL_NAMES[difficulty];
  const name = songFileName(song?.details?.[level] ?? "");
  const [file] =
    name === undefined
      ? []
      : yield* db
          .select({ content: songFiles.content })
          .from(songFiles)
          .where(eq(songFiles.name, name));
  return { code: songCode, name: song?.name ?? `${songCode}`, level, beatmap: file?.content };
});

const watch = Effect.fn("watchPlay")(function* ({ start, play }: Steps) {
  const { db } = yield* Database;
  const [last] = yield* db.select({ id: plays.id }).from(plays).orderBy(desc(plays.id)).limit(1);
  yield* Effect.promise(start);

  const started = yield* waitFor(
    db
      .select({
        id: plays.id,
        songCode: plays.songCode,
        difficulty: plays.difficulty,
        loggedInAt: sessions.createdAt,
      })
      .from(plays)
      .innerJoin(
        sessions,
        and(eq(sessions.playerId, plays.playerId), eq(sessions.isReplaced, false)),
      )
      .where(gt(plays.id, last?.id ?? 0))
      .limit(1)
      .pipe(Effect.map(([row]) => row)),
    TIME_TO_START,
    "The game started no song. Choose one, so that its Start button is on the screen",
  );
  const song = yield* beatmapOf(started.songCode, started.difficulty, started.loggedInAt);
  yield* Effect.tryPromise({
    try: () => play(song),
    catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
  });

  const { score, miss, good, perfect, superPerfect, maxCombo, rejection } = yield* waitFor(
    db
      .select({
        score: plays.score,
        miss: plays.miss,
        good: plays.good,
        perfect: plays.perfect,
        superPerfect: plays.superPerfect,
        maxCombo: plays.maxCombo,
        rejection: plays.rejection,
      })
      .from(plays)
      .where(and(eq(plays.id, started.id), isNotNull(plays.completedAt)))
      .pipe(Effect.map(([row]) => row)),
    TIME_TO_FINISH,
    "The song did not count as finished. Too many notes were missed",
  );
  return [
    `${song.name}, ${song.level}: ${score} points, longest combo ${maxCombo}`,
    `${superPerfect} super perfect, ${perfect} perfect, ${good} good, ${miss} missed`,
    ...(rejection === null ? [] : [`The server did not accept the result: ${rejection}`]),
  ].join("\n");
});

export const watchPlay = (steps: Steps): Promise<string> =>
  Effect.runPromise(Effect.provide(watch(steps), Database.layer));

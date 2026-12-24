import { type GameCatalog, themesIn } from "@sslo/content/catalog";
import type { EventGoal } from "@sslo/content/missions";
import { Database } from "@sslo/database/Database";
import { mail } from "@sslo/database/schema";
import type { Difficulty, Grade } from "@sslo/database/types";
import { Effect, Schema } from "effect";
import { TestClock } from "effect/testing";
import { Cards } from "../src/cards/Cards.ts";
import { maxLevel } from "../src/cards/grades.ts";
import { Catalog } from "../src/catalog/Catalog.ts";
import { LiveContent } from "../src/content/LiveContent.ts";
import { noteCount } from "../src/songs/scoring.ts";
import { resultOf, setPlayer, type TestPlayer } from "./TestApp.ts";

type SongGoal = Extract<EventGoal, { kind: "songs" }>;
type CardGoal = Extract<EventGoal, { kind: "cards" }>;
type PowerUpGoal = Extract<EventGoal, { kind: "power_ups" }>;

/** Enough for any mission, so that only the missions decide what works. */
const PLENTY = { cardSlotsBought: 100_000, headphones: 100_000, rhythmPoints: 100_000_000 };

const songsFor = ({ songs }: GameCatalog, { songs: scope, isDistinct, count }: SongGoal) => {
  const fitting = songs.filter(
    ({ code, group, isHidden }) =>
      !isHidden &&
      (scope.kind === "any" ||
        (scope.kind === "song" ? scope.song === code : scope.group === group)),
  );
  return Array.from({ length: count }, (_, index) => fitting[isDistinct ? index : 0]?.code ?? 0);
};

/** The cards of the catalog that a mission is about. */
export const cardsFor = (catalog: GameCatalog, { cards: scope, isPrism }: CardGoal) => {
  const artists = new Map(
    catalog.groups.flatMap(({ members }) => members.map(({ code, artist }) => [code, artist])),
  );
  return themesIn(catalog).flatMap((theme) =>
    theme.cards.filter((card) => {
      if (isPrism && !card.isPrism) return false;
      switch (scope.kind) {
        case "any":
          return true;
        case "artist":
          return artists.get(card.member) === scope.artist;
        case "group":
          return (
            theme.group === scope.group && (scope.member === null || scope.member === card.member)
          );
        case "theme":
          return (
            theme.code === scope.theme && (scope.member === null || scope.member === card.member)
          );
      }
    }),
  );
};

const play = Effect.fnUntraced(function* (player: TestPlayer, code: number, goal: SongGoal) {
  const song = (yield* (yield* LiveContent).current).songs.get(code);
  if (song === undefined) return yield* Effect.die(`there is no song ${code}`);
  // The server does not believe a high score without good cards
  if (goal.minScore !== null) {
    const { catalog } = yield* (yield* LiveContent).current;
    const deck = themesIn(catalog).find(({ group }) => group === song.groupData)?.cards ?? [];
    yield* (yield* Cards).create(
      player.id,
      deck.map(({ code: cardCode }) => ({ cardCode, grade: 4, level: 50 })),
      true,
    );
  }
  const needsNotes = goal.minScore !== null || goal.minSuperPerfects !== null;
  const difficulty: Difficulty = goal.difficulty ?? (needsNotes ? 2 : 0);
  const { musicID } = yield* resultOf(
    player.call("Game.stageStart", code, difficulty, 0, false),
    Schema.Struct({ musicID: Schema.Int }),
  );
  yield* TestClock.adjust(`${Math.ceil(song.seconds)} seconds`);
  const notes = noteCount(song, difficulty);
  const result = [goal.minScore ?? 500_000, 0, 0, 0, notes, notes, 0, false, 0];
  yield* player.call("Game.stageComplete", musicID, ...result);
});

const powerUp = Effect.fnUntraced(function* (player: TestPlayer, goal: PowerUpGoal) {
  const cards = yield* Cards;
  const all = [...(yield* Catalog).cards.values()];
  const target = all.find(
    ({ intensifyPercentage, groupID }) =>
      intensifyPercentage === 0 && (goal.group === null || groupID === goal.group),
  );
  const material = all.find(({ intensifyPercentage }) => intensifyPercentage === 100);
  if (target === undefined || material === undefined) return yield* Effect.die("no cards for it");
  const step = Math.min(maxLevel(goal.grade) - 1, 5);
  for (let left = goal.count; left > 0; left -= step) {
    const [strong, ...used] = yield* cards.create(player.id, [
      { cardCode: target.code, grade: goal.grade, level: 1 },
      ...Array.from(
        { length: Math.min(step, left) },
        () => ({ cardCode: material.code, grade: 0, level: 1 }) as const,
      ),
    ]);
    const ids = JSON.stringify(used.map(({ id }) => id));
    yield* player.call("CardInventory.intensify", strong?.id, ids, 1, 1);
  }
});

/** Lets the player take cards from the mailbox. */
export const receiveCards = Effect.fnUntraced(function* (
  player: TestPlayer,
  cards: ReadonlyArray<{ readonly cardCode: number; readonly grade: Grade }>,
) {
  const { db } = yield* Database;
  const [message] = yield* db
    .insert(mail)
    .values({
      playerId: player.id,
      gift: { kind: "cards", item: 2, cards: cards.map((card) => ({ ...card, level: 1 })) },
      subject: "Cards",
      description: "For a mission",
      expiresAt: new Date("2100-01-01"),
    })
    .returning();
  yield* player.call("PostBox.takeAttachment", message?.id, true);
});

/** Does exactly what a mission asks for, with the calls that the game makes. */
export const doMission = Effect.fnUntraced(function* (player: TestPlayer, goal: EventGoal) {
  yield* setPlayer(player.id, PLENTY);
  const { catalog } = yield* (yield* LiveContent).current;
  switch (goal.kind) {
    case "songs": {
      for (const code of songsFor(catalog, goal)) yield* play(player, code, goal);
      return;
    }
    case "cards": {
      const fitting = cardsFor(catalog, goal);
      yield* receiveCards(
        player,
        Array.from({ length: goal.count }, (_, index) => ({
          cardCode: fitting[index % fitting.length]?.code ?? 0,
          grade: goal.grade,
        })),
      );
      return;
    }
    case "power_ups":
      yield* powerUp(player, goal);
      return;
    case "missions":
    case "purchases":
    case "attendance":
  }
});

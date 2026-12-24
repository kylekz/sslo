import { assert, layer } from "@effect/vitest";
import { Database } from "@sslo/database/Database";
import { cards, ledger, missionProgress, players, sessions } from "@sslo/database/schema";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { cleanUp } from "../src/Cleanup.ts";
import { GameCode } from "../src/game/GameError.ts";
import { codeOf, createGuest, login, newPlayer, TestApp } from "./TestApp.ts";

layer(TestApp)("Cleanup", (it) => {
  it.effect(
    "removes abandoned guests, old missions and old sessions, and nothing a player owns",
    () =>
      Effect.gen(function* () {
        const { db } = yield* Database;
        const player = yield* newPlayer("HeeJin");
        yield* player.call("Mission.getMissionList");
        yield* createGuest;
        const count = Effect.all({
          players: db.$count(players),
          cards: db.$count(cards),
          ledger: db.$count(ledger),
          missions: db.$count(missionProgress),
          sessions: db.$count(sessions),
        });

        yield* TestClock.adjust("6 days");
        yield* cleanUp();
        assert.deepStrictEqual(yield* count, {
          players: 2,
          cards: 11,
          ledger: 3,
          missions: 10,
          sessions: 1,
        });

        yield* TestClock.adjust("25 days");
        yield* cleanUp();
        assert.deepStrictEqual(yield* count, {
          players: 1,
          cards: 11,
          ledger: 3,
          missions: 0,
          sessions: 0,
        });
        assert.strictEqual(yield* codeOf(login(player.guest)), GameCode.Ok);
      }),
  );
});

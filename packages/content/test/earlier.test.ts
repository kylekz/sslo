import { assert, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { GameCatalog } from "../src/catalog.ts";
import { GameContent, ORIGINAL_CONTENT } from "../src/GameContent.ts";
import { ORIGINAL_MISSIONS } from "../src/regularMissions.ts";

it.effect("reads publications from before songs could be new", () =>
  Effect.gen(function* () {
    const group = {
      code: 1,
      name: "[+ +]",
      emblem: "/e",
      cover: "/c",
      background: "/b",
      members: [],
    };
    const catalog = yield* Schema.decodeUnknownEffect(GameCatalog)({
      artists: [],
      groups: [group],
      edges: [],
      releases: [],
      songs: [{ code: 1, name: "Hi High", group: 1 }],
    });
    assert.deepStrictEqual(catalog.groups, [{ ...group, album: null }]);
    assert.deepStrictEqual(catalog.songs, [
      { code: 1, name: "Hi High", group: 1, isHidden: false, details: null },
    ]);
  }),
);

it.effect("reads publications from before there were events and missions", () =>
  Effect.gen(function* () {
    const { events: _, lastEventId: __, missionPool: ___, ...before } = ORIGINAL_CONTENT;
    assert.deepStrictEqual(
      yield* Schema.decodeUnknownEffect(GameContent)(before),
      ORIGINAL_CONTENT,
    );
    const empty = { artists: [], groups: [], edges: [], releases: [], songs: [] };
    const catalog = yield* Schema.decodeUnknownEffect(GameCatalog)(empty);
    assert.deepStrictEqual(catalog.events, []);
    assert.deepStrictEqual(catalog.missions, ORIGINAL_MISSIONS);
  }),
);

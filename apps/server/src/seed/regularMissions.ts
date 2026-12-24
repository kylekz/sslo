import { ORIGINAL_MISSIONS } from "@sslo/content/regularMissions";
import { Database } from "@sslo/database/Database";
import { regularMissions } from "@sslo/database/schema";
import { Effect } from "effect";
import type { ContentKind } from "./kinds.ts";

const addOriginals = Effect.gen(function* () {
  const { db } = yield* Database;
  yield* db.insert(regularMissions).values(
    ORIGINAL_MISSIONS.map(({ title, text, ...mission }, position) => ({
      ...mission,
      position,
      title: title.english,
      koreanTitle: title.korean,
      text: text.english,
      koreanText: text.korean,
    })),
  );
});

export const daily = {
  name: "daily and weekly missions",
  tables: [regularMissions],
  addOriginals,
} satisfies ContentKind;

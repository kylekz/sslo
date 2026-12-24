import type { CardScope, EventGoal, SongScope } from "@sslo/content/missions";
import { Schema } from "effect";

/** A row of `mdd`, which says what the original missions ask for. */
export const Condition = Schema.Struct({
  code: Schema.Int,
  type: Schema.Int,
  conditionScript: Schema.NullOr(Schema.String),
});
export type Condition = typeof Condition.Type;

const Key = Schema.optionalKey(Schema.Int);
const Grade = Schema.optionalKey(Schema.Literals([0, 1, 2, 3, 4]));

/** All keys have to match. docs/missions.md explains each. */
const Script = Schema.fromJsonString(
  Schema.Struct({
    play: Key,
    group: Key,
    music: Key,
    difficult: Schema.optionalKey(Schema.Literals([0, 1, 2])),
    miss: Key,
    good: Key,
    sperfect: Key,
    score: Key,
    artist: Key,
    theme: Key,
    grade: Grade,
    cardtype: Schema.optionalKey(Schema.Literals([0, 2])),
    upgradeout: Schema.optionalKey(Schema.Literals([0, 1])),
    unduplicate: Schema.optionalKey(Schema.Literal(1)),
    success: Schema.optionalKey(Schema.Literals([0, 1])),
    missiongroup: Key,
  }),
);
const decode = Schema.decodeUnknownSync(Script, { onExcessProperty: "error" });
type Script = typeof Script.Type;

/** What each type counts, in events and in star passes. */
const TYPES: ReadonlyMap<number, EventGoal["kind"]> = new Map([
  [5001, "songs"],
  [5002, "cards"],
  [5003, "power_ups"],
  [5004, "missions"],
  [6000, "songs"],
  [6001, "cards"],
  [6002, "attendance"],
  [6003, "power_ups"],
]);

const cardsOf = ({ group, theme }: Script, member: number | null): CardScope => {
  if (theme !== undefined) return { kind: "theme", theme, member };
  return group === undefined ? { kind: "any" } : { kind: "group", group, member };
};

const songsOf = ({ group, music }: Script): SongScope => {
  if (music !== undefined) return { kind: "song", song: music };
  return group === undefined ? { kind: "any" } : { kind: "group", group };
};

/**
 * Reads what an original mission asks for. `memberOf` finds the member whose cards are meant, because most conditions
 * name a copy of that member that only existed during the event. Fails on anything that we do not know.
 */
export const goalOf = (
  { code, type, conditionScript }: Condition,
  count: number,
  memberOf: (artist: number, scope: Pick<Script, "group" | "theme">) => number,
): EventGoal => {
  const script = conditionScript === null ? {} : decode(conditionScript);
  const { artist } = script;
  const kind = TYPES.get(type);
  switch (kind) {
    case "songs":
      return {
        kind,
        songs: songsOf(script),
        difficulty: script.difficult ?? null,
        maxMisses: script.miss ?? null,
        maxGoods: script.good ?? null,
        minSuperPerfects: script.sperfect ?? null,
        minScore: script.score ?? null,
        isFullCombo: false,
        isDistinct: false,
        count,
      };
    case "cards":
      return {
        kind,
        cards: cardsOf(script, artist === undefined ? null : memberOf(artist, script)),
        grade: script.grade ?? 0,
        isPrism: script.cardtype === 2,
        // Some rows of star passes say `success` here, and their texts leave out upgrades
        includesUpgrades: script.upgradeout !== 1 && script.success === undefined,
        isDistinct: script.unduplicate === 1,
        count,
      };
    case "power_ups":
      return {
        kind,
        group: script.group ?? null,
        grade: script.grade ?? 0,
        isSuccess: script.success === 1,
        count,
      };
    case "attendance":
      return { kind, count };
    case "missions":
      return { kind, of: script.missiongroup === undefined ? "event" : "tab", count };
    default:
      throw new Error(`condition ${code} has the unknown type ${type}`);
  }
};

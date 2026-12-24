import { PERIOD } from "@sslo/content/events";
import type { PassGoal } from "@sslo/content/missions";
import { DAYS_IN_WEEK } from "@sslo/content/passes";
import { Database } from "@sslo/database/Database";
import { passLevels, passMissions, starPasses } from "@sslo/database/schema";
import { Effect, Schema } from "effect";
import { readTable } from "../catalog/Catalog.ts";
import { STAR_PASS } from "../content/passTables.ts";
import { prizeOfPass } from "../economy/originalPrizes.ts";
import { Condition, goalOf } from "../missions/originalGoals.ts";
import { pathOf } from "./collectibles.ts";
import type { ContentKind } from "./kinds.ts";
import { linkOf, PERIODS, TextRow } from "./missionEvents.ts";

const EventRow = Schema.Struct({
  code: Schema.Int,
  eventType: Schema.Int,
  eventCode: Schema.Int,
  eventNameLocale: Schema.Int,
  helpDescLocale: Schema.Int,
  eventImageMain: Schema.String,
});

const PassRow = Schema.Struct({
  code: Schema.Int,
  passMaxTier: Schema.Int,
  /** For one level, in diamonds. */
  tierPrice: Schema.Int,
});

const FreeRow = Schema.Struct({
  code: Schema.Int,
  starPassID: Schema.Int,
  passTier: Schema.Int,
  passExperience: Schema.Int,
  /** Not every level has a free reward. */
  freePassItemIcon: Schema.NullOr(Schema.Int),
  freePassRewardQuantity: Schema.NullOr(Schema.Int),
});

const PremiumRow = Schema.Struct({
  code: Schema.Int,
  starPassID: Schema.Int,
  passTier: Schema.Int,
  premiumPassItemIcon: Schema.Int,
  premiumPassQuantity: Schema.Int,
  previewImage: Schema.NullOr(Schema.String),
});

const MissionRow = Schema.Struct({
  code: Schema.Int,
  starPassID: Schema.Int,
  /** 0 for daily missions. */
  weeklyMissionType: Schema.Int,
  /** From 0 for Sunday. One pass has 7 for it, so the game never showed its missions on Sundays. */
  dailyMissionType: Schema.NullOr(Schema.Int),
  orderIndex: Schema.Int,
  titleLocale: Schema.Int,
  descLocale: Schema.Int,
  conditionCode: Schema.Int,
  value: Schema.Int,
  rewardQuantity: Schema.Int,
  uri: Schema.NullOr(Schema.String),
});
type MissionRow = typeof MissionRow.Type;

/** Lines that are not true here: which limited themes are left out, and that cards are kept for two weeks. */
const OUTDATED = /updated before|이전에 업데이트|14 days|14일/;

const cleanHelp = (text: string): string =>
  text
    .replaceAll("\r", "")
    .replace(PERIODS, PERIOD)
    .split(/\n(?=[※*])/)
    .filter((line) => !OUTDATED.test(line))
    .join("\n")
    .trim();

/** Missions that say "upgrade not included" in both languages, while their conditions count upgrades. */
const WITHOUT_UPGRADES: ReadonlySet<number> = new Set([171, 176, 181, 186, 191, 196, 201]);

/** The premium pass was sold for real money. This is our price for all of them, in diamonds. */
const PREMIUM_PRICE = 1_000;

/** The star passes of the original game, without their dates. Their missions keep the numbers they had. */
const addOriginals = Effect.gen(function* () {
  const { db } = yield* Database;
  const tables = yield* Effect.all({
    list: readTable("emt", EventRow),
    passes: readTable("sps", PassRow),
    free: readTable("fpr", FreeRow),
    premium: readTable("ppr", PremiumRow),
    missions: readTable("pms", MissionRow),
    conditions: readTable("mdd", Condition),
    texts: readTable("lcd", TextRow),
  });
  const texts = new Map(tables.texts.map((text) => [text.code, text]));
  const conditions = new Map(tables.conditions.map((condition) => [condition.code, condition]));

  const textOf = (code: number, clean = (text: string) => text.trim()) => {
    const { enUS, koKR } = texts.get(code) ?? {};
    return { english: clean(enUS ?? "Unknown"), korean: koKR == null ? null : clean(koKR) };
  };

  const readGoal = ({ code, conditionCode, value }: MissionRow): PassGoal => {
    const condition = conditions.get(conditionCode);
    if (condition === undefined) throw new Error(`pass mission ${code} has no condition`);
    const goal = goalOf(condition, value, (artist) => {
      throw new Error(`pass mission ${code} names the artist ${artist}`);
    });
    if (goal.kind === "missions") throw new Error(`pass mission ${code} counts others`);
    return goal.kind === "cards" && WITHOUT_UPGRADES.has(code)
      ? { ...goal, includesUpgrades: false }
      : goal;
  };

  for (const { code, passMaxTier, tierPrice } of tables.passes) {
    const event = tables.list.find(
      ({ eventType, eventCode }) => eventType === STAR_PASS && eventCode === code,
    );
    if (event === undefined) throw new Error(`star pass ${code} is not in the list of events`);
    const free = tables.free.filter(({ starPassID }) => starPassID === code);
    const premium = new Map(
      tables.premium.flatMap((row) => (row.starPassID === code ? [[row.passTier, row]] : [])),
    );
    const banner = pathOf(event.eventImageMain);
    const best = premium.get(passMaxTier)?.previewImage;
    const name = textOf(event.eventNameLocale);
    const help = textOf(event.helpDescLocale, cleanHelp);
    yield* db.insert(starPasses).values({
      code,
      name: name.english,
      koreanName: name.korean,
      help: help.english,
      koreanHelp: help.korean,
      banner,
      preview: best == null ? banner : pathOf(best),
      levelPrice: tierPrice,
      premiumPrice: PREMIUM_PRICE,
    });
    yield* db.insert(passLevels).values(
      free.map(({ passTier, passExperience, freePassItemIcon, freePassRewardQuantity }) => {
        const row = premium.get(passTier);
        if (row === undefined) throw new Error(`star pass ${code} has no level ${passTier}`);
        const { premiumPassItemIcon, premiumPassQuantity, previewImage } = row;
        return {
          passCode: code,
          level: passTier,
          points: passExperience,
          free:
            freePassItemIcon === null || freePassRewardQuantity === null
              ? null
              : prizeOfPass(code, freePassItemIcon, freePassRewardQuantity),
          premium: prizeOfPass(code, premiumPassItemIcon, premiumPassQuantity),
          // That of the last level belongs to the pass
          preview: previewImage === null || passTier === passMaxTier ? null : pathOf(previewImage),
        };
      }),
    );
    yield* db.insert(passMissions).values(
      tables.missions
        .filter(({ starPassID }) => starPassID === code)
        .map((mission) => {
          const { weeklyMissionType: week, dailyMissionType: day } = mission;
          const title = textOf(mission.titleLocale);
          const text = textOf(mission.descLocale);
          return {
            code: mission.code,
            passCode: code,
            weekday: week === 0 && day !== null ? day % DAYS_IN_WEEK : null,
            week: week === 0 ? null : week,
            position: mission.orderIndex,
            title: title.english,
            koreanTitle: title.korean,
            text: text.english,
            koreanText: text.korean,
            goal: readGoal(mission),
            points: mission.rewardQuantity,
            link: mission.uri === null ? null : linkOf(mission.uri),
          };
        }),
    );
  }
});

export const passes = {
  name: "star passes",
  tables: [starPasses, passLevels, passMissions],
  addOriginals,
} satisfies ContentKind;

import type { DeedGoal, RegularMission } from "./missions.ts";

/** Clearing songs in any way. */
const songs = <Scope>(scope: Scope, count: number) => ({
  kind: "songs" as const,
  songs: scope,
  difficulty: null,
  maxMisses: null,
  maxGoods: null,
  minSuperPerfects: null,
  minScore: null,
  isFullCombo: false,
  isDistinct: false,
  count,
});

/** Every power up counts, also one that fails. The game's own condition says something else than its text. */
const powerUps = (count: number) =>
  ({ kind: "power_ups", group: null, grade: 0, isSuccess: false, count }) satisfies DeedGoal;

const CARD_PACKS = { kind: "shop", tab: "card_packs" } as const;

/**
 * The daily and weekly missions of the original game, by their numbers there. Two more were about watching ads, which
 * the patched game cannot show.
 */
export const ORIGINAL_MISSIONS: ReadonlyArray<RegularMission> = [
  {
    code: 1,
    period: "daily",
    use: "always",
    title: { english: "Daily Song Play I", korean: "데일리 곡 플레이 I" },
    text: {
      english: "Clear any song by {group} (any difficulty)",
      korean: "{group}의 곡을 클리어하세요. (난이도 상관없이)",
    },
    goal: songs({ kind: "group_of_the_day" }, 1),
    reward: { kind: "currency", currency: "headphone", quantity: 3 },
    link: { kind: "songs_of_the_day" },
  },
  {
    code: 2,
    period: "daily",
    use: "always",
    title: { english: "Daily Song Play II", korean: "데일리 곡 플레이 II" },
    text: {
      english: "Clear {song} by {group} (any difficulty)",
      korean: "{group}의 곡 {song}(을/를) 클리어하세요. (난이도 상관없이)",
    },
    goal: songs({ kind: "song_of_the_day" }, 1),
    reward: { kind: "currency", currency: "rhythm_point", quantity: 1000 },
    link: { kind: "songs_of_the_day" },
  },
  {
    code: 3,
    period: "daily",
    use: "always",
    title: { english: "Daily Card Power Up", korean: "데일리 카드 강화" },
    text: {
      english: "Try Card Power Up {count} time.",
      korean: "카드 강화를 {count}회 시도하세요.",
    },
    goal: powerUps(1),
    reward: { kind: "currency", currency: "rhythm_point", quantity: 1500 },
    link: { kind: "cards" },
  },
  {
    code: 4,
    period: "daily",
    use: "always",
    title: { english: "Daily Card Purchase", korean: "데일리 카드 구매" },
    text: {
      english: "Purchase {count} Card from Shop.",
      korean: "카드 상점에서 카드를 {count}장 구매하세요.",
    },
    goal: { kind: "purchases", count: 1 },
    reward: {
      kind: "single_cards",
      pool: { kind: "regular" },
      grade: 1,
      isPrism: false,
      quantity: 1,
    },
    link: CARD_PACKS,
  },
  {
    code: 5,
    period: "daily",
    use: "always",
    title: { english: "Daily Mission Clear", korean: "데일리 미션 클리어" },
    text: {
      english: "Clear {count} daily missions.",
      korean: "데일리 미션을 {count}회 성공하세요.",
    },
    goal: { kind: "missions", count: 4 },
    reward: {
      kind: "single_cards",
      pool: { kind: "regular" },
      grade: 2,
      isPrism: false,
      quantity: 1,
    },
    link: null,
  },
  {
    code: 11,
    period: "weekly",
    use: "always",
    title: { english: "Weekly Song Play", korean: "위클리 곡 플레이" },
    text: {
      english: "Clear song {count} times. (any difficulty)",
      korean: "난이도에 상관없이 곡을 {count}회 클리어하세요.",
    },
    goal: songs({ kind: "any" }, 20),
    reward: { kind: "currency", currency: "rhythm_point", quantity: 5000 },
    link: { kind: "songs", songs: { kind: "any" }, difficulty: null },
  },
  {
    code: 12,
    period: "weekly",
    use: "always",
    title: { english: "Weekly Card Power Up", korean: "위클리 카드 강화" },
    text: {
      english: "Try Card Power Up {count} times.",
      korean: "카드 강화를 {count}회 시도하세요.",
    },
    goal: powerUps(7),
    reward: { kind: "currency", currency: "rhythm_point", quantity: 10_000 },
    link: { kind: "cards" },
  },
  {
    code: 13,
    period: "weekly",
    use: "always",
    title: { english: "Weekly Card Purchase", korean: "위클리 카드 구매" },
    text: {
      english: "Purchase {count} Cards from Shop.",
      korean: "카드 상점에서 카드를 {count}장 구매하세요.",
    },
    goal: { kind: "purchases", count: 7 },
    reward: {
      kind: "single_cards",
      pool: { kind: "regular" },
      grade: 2,
      isPrism: false,
      quantity: 1,
    },
    link: CARD_PACKS,
  },
  {
    code: 14,
    period: "weekly",
    use: "always",
    title: { english: "Daily Mission Clear", korean: "데일리 미션 클리어" },
    text: {
      english: "Complete [Daily Mission Clear] {count} times.",
      korean: "[데일리 미션 클리어]를 {count}회 성공하세요.",
    },
    goal: { kind: "daily_sets", count: 5 },
    reward: {
      kind: "single_cards",
      pool: { kind: "regular" },
      grade: 3,
      isPrism: false,
      quantity: 1,
    },
    link: null,
  },
  {
    code: 15,
    period: "weekly",
    use: "always",
    title: { english: "Weekly Mission Clear", korean: "위클리 미션 클리어" },
    text: {
      english: "Clear {count} weekly missions.",
      korean: "위클리 미션을 {count}회 성공하세요.",
    },
    goal: { kind: "missions", count: 4 },
    reward: { kind: "currency", currency: "diamond", quantity: 50 },
    link: null,
  },
];

import type { CardScope, DeedGoal, RegularGoal, SongGoal } from "@sslo/content/missions";
import type { Card } from "../catalog/Catalog.ts";
import type { Deed } from "./deeds.ts";

/** What the rules have to look up. */
export type Facts = {
  readonly card: (code: number) => Card | undefined;
  /** Who a member of an album is, by the number they have there. */
  readonly artistOf: (member: number) => number | undefined;
  /** What the server picked for daily missions. */
  readonly today: { readonly group: number | undefined; readonly song: number | undefined };
};

/** How far a player is with a mission. */
export type Tally = {
  readonly progress: number;
  /** The songs or cards that were counted, if each one only counts once. */
  readonly counted: ReadonlyArray<number>;
};

type SongCleared = Extract<Deed, { kind: "song_cleared" }>;

const isAboutSong = (
  songs: SongGoal["songs"],
  { songCode, groupCode }: SongCleared,
  { today }: Facts,
): boolean => {
  switch (songs.kind) {
    case "any":
      return true;
    case "group":
      return songs.group === groupCode;
    case "song":
      return songs.song === songCode;
    case "group_of_the_day":
      return today.group === groupCode;
    case "song_of_the_day":
      return today.song === songCode;
  }
};

const isGoodEnough = (goal: SongGoal, deed: SongCleared): boolean =>
  (goal.difficulty === null || goal.difficulty === deed.difficulty) &&
  (goal.maxMisses === null || deed.misses <= goal.maxMisses) &&
  (goal.maxGoods === null || deed.goods <= goal.maxGoods) &&
  (goal.minSuperPerfects === null || deed.superPerfects >= goal.minSuperPerfects) &&
  (goal.minScore === null || deed.score >= goal.minScore) &&
  (!goal.isFullCombo || deed.isFullCombo);

const isAboutCard = (cards: CardScope, card: Card, { artistOf }: Facts): boolean => {
  switch (cards.kind) {
    case "any":
      return true;
    case "artist":
      return artistOf(card.artistID) === cards.artist;
    case "group":
      return (
        card.groupID === cards.group && (cards.member === null || cards.member === card.artistID)
      );
    case "theme":
      return (
        card.theme === cards.theme && (cards.member === null || cards.member === card.artistID)
      );
  }
};

const times = (count: number, code = 0): ReadonlyArray<number> =>
  Array.from({ length: count }, () => code);

/** The song or card for each time that something counts. Where there is none, the number means nothing. */
const hitsOf = (goal: DeedGoal, deed: Deed, facts: Facts): ReadonlyArray<number> => {
  switch (goal.kind) {
    case "songs":
      return deed.kind === "song_cleared" &&
        isAboutSong(goal.songs, deed, facts) &&
        isGoodEnough(goal, deed)
        ? [deed.songCode]
        : [];
    case "cards": {
      if (deed.kind !== "cards_received" || (deed.isUpgrade && !goal.includesUpgrades)) return [];
      return deed.cards.flatMap(({ cardCode, grade }) => {
        const card = facts.card(cardCode);
        // Power-up cards are only cards by name. Nobody can collect or play them
        const counts =
          card !== undefined &&
          card.intensifyPercentage === 0 &&
          grade >= goal.grade &&
          (!goal.isPrism || card.type === 1) &&
          isAboutCard(goal.cards, card, facts);
        return counts ? [cardCode] : [];
      });
    }
    case "power_ups": {
      if (deed.kind !== "card_powered_up" || deed.card.grade < goal.grade) return [];
      const { cardCode } = deed.card;
      if (goal.group !== null && facts.card(cardCode)?.groupID !== goal.group) return [];
      return times(goal.isSuccess ? deed.successes : deed.attempts, cardCode);
    }
    case "purchases":
      return deed.kind === "cards_bought" ? times(deed.count) : [];
    case "attendance":
      return deed.kind === "attended" ? times(1) : [];
  }
};

/** Counts deeds for a mission. */
export const advance = (
  goal: DeedGoal,
  { progress, counted }: Tally,
  deeds: ReadonlyArray<Deed>,
  facts: Facts,
): Tally => {
  const hits = deeds.flatMap((deed) => hitsOf(goal, deed, facts));
  if ((goal.kind === "songs" || goal.kind === "cards") && goal.isDistinct) {
    const all = [...new Set([...counted, ...hits])];
    return { progress: all.length, counted: all };
  }
  return { progress: progress + hits.length, counted };
};

/** Whether a mission counts what the player does, and not other missions. */
export const isAboutDeeds = <Goal extends { readonly kind: RegularGoal["kind"] }>(
  goal: Goal,
): goal is Extract<Goal, { kind: DeedGoal["kind"] }> =>
  goal.kind !== "missions" && goal.kind !== "daily_sets";

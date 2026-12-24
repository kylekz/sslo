import type { PrizeOptions } from "@/lib/describe";
import { rewardKinds } from "@/lib/missions";
import type { CalendarDay } from "@sslo/content/calendars";
import { CalendarPrize } from "@sslo/content/prizes";
import { Schema } from "effect";

export type CalendarDays = ReadonlyArray<CalendarDay>;

const isCalendarPrize = Schema.is(CalendarPrize);

/** What a day can give. The window of the game could not show the others. */
export const calendarKinds = (options: PrizeOptions) =>
  rewardKinds(options).filter(({ prize }) => isCalendarPrize(prize));

/** Something to do with many days at once. Days are counted from 1. */
export type DaysChange =
  | {
      readonly kind: "gift";
      readonly from: number;
      readonly to: number;
      /** 1 for all of these days, or 7 for every seventh. */
      readonly every: number;
      readonly prize: CalendarPrize;
      /** How much more each of these days gives than the one before. Packs and cards to choose have no number. */
      readonly more: number;
      /** Whether it comes on top of what a day has already. */
      readonly isExtra: boolean;
    }
  /** New days are like the last one. */
  | { readonly kind: "count"; readonly count: number };

export const changeDays = (days: CalendarDays, change: DaysChange): CalendarDays => {
  switch (change.kind) {
    case "gift": {
      const { from, to, every, prize, more, isExtra } = change;
      return days.map((gifts, index) => {
        const place = index + 1 - from;
        if (place < 0 || index + 1 > to || place % every !== 0) return gifts;
        const gift =
          "quantity" in prize
            ? { ...prize, quantity: prize.quantity + more * (place / every) }
            : prize;
        return isExtra ? [...gifts, gift] : [gift];
      });
    }
    case "count": {
      const last = days.at(-1);
      return last === undefined
        ? days
        : Array.from({ length: change.count }, (_, index) => days[index] ?? last);
    }
  }
};

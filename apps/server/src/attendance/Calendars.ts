import {
  type CalendarDay,
  COMEBACK_GIFTS,
  COMEBACK_LASTS,
  endAfterDays,
} from "@sslo/content/calendars";
import { gameCodeOf, isRunOf } from "@sslo/content/events";
import { dayAt, daysBetween, momentOf } from "@sslo/content/koreanDays";
import { Database } from "@sslo/database/Database";
import { calendarAttendance, comebacks } from "@sslo/database/schema";
import { and, desc, eq, isNull } from "drizzle-orm";
import { Context, DateTime, Effect, Layer } from "effect";
import { LiveContent } from "../content/LiveContent.ts";
import { Rewards } from "../economy/Rewards.ts";
import { RewardItem, rewardView } from "../economy/rewardView.ts";
import { isStillOn } from "../events/runs.ts";
import { GameCode, GameError, refuse } from "../game/GameError.ts";
import * as KoreanTime from "../KoreanTime.ts";
import type { Player } from "../players/Players.ts";

/** A calendar that the player's game has. */
type KnownCalendar = {
  /** The run on the schedule, or null for the calendar that new players get. */
  readonly runId: number | null;
  /** What the player's game shows, so that nobody gets something else. */
  readonly days: ReadonlyArray<CalendarDay>;
  readonly endsAt: number;
  /** Whether it counts days and gives gifts. The game goes by its own tables, also if staff ended it since the login. */
  readonly isOn: boolean;
  /** The client only shows rewards with exactly this tag. */
  readonly tag: string;
  /** For the ledger. */
  readonly reason: string;
};

/** Which calendar a call is about. The game knows a run by its number. */
export type CalendarKey =
  { readonly kind: "event"; readonly gameCode: number } | { readonly kind: "welcome" };

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const live = yield* LiveContent;
  const rewards = yield* Rewards;

  const eventCalendars = Effect.gen(function* () {
    const { epochMilliseconds: time } = yield* DateTime.now;
    const newest = yield* live.current;
    const { content, catalog } = yield* live.atLogin;
    return content.events.flatMap((run): ReadonlyArray<KnownCalendar> => {
      const calendar = catalog.events.find((event) => isRunOf(run, event));
      if (calendar?.kind !== "calendar") return [];
      return [
        {
          runId: run.id,
          days: calendar.days,
          endsAt: momentOf(run.endsAt),
          isOn: isStillOn(run, newest, time),
          tag: "newAndComebackAttendance-event",
          reason: `calendar:${run.id}`,
        },
      ];
    });
  });

  /** Undefined for players who are not new any more. */
  const welcomeCalendar = Effect.fnUntraced(function* ({ createdAt }: Player) {
    const { epochMilliseconds: time } = yield* DateTime.now;
    const { isOn } = (yield* live.current).content.welcome;
    const shown = (yield* live.atLogin).content.welcome;
    const endsAt = endAfterDays(createdAt, shown.lasts);
    if (!shown.isOn || time >= endsAt) return undefined;
    return {
      runId: null,
      days: shown.days,
      // The button in the lobby goes away with the end
      endsAt: isOn ? endsAt : time,
      isOn,
      tag: "newAndComebackAttendance-new",
      reason: "welcome",
    } satisfies KnownCalendar;
  });

  const rowsOf = ({ id }: Player, { runId }: KnownCalendar) =>
    and(
      eq(calendarAttendance.playerId, id),
      runId === null ? isNull(calendarAttendance.runId) : eq(calendarAttendance.runId, runId),
    );

  /** Counts today, unless the calendar is over or all of it is open. Returns the days that are open, in their order. */
  const attend = Effect.fnUntraced(function* (player: Player, calendar: KnownCalendar) {
    const day = KoreanTime.day(yield* KoreanTime.now);
    const attended = yield* db
      .select()
      .from(calendarAttendance)
      .where(rowsOf(player, calendar))
      .orderBy(calendarAttendance.number);
    const isComplete = attended.length >= calendar.days.length;
    if (!calendar.isOn || isComplete || attended.some((row) => row.day === day)) return attended;
    const added = yield* db
      .insert(calendarAttendance)
      .values({
        playerId: player.id,
        runId: calendar.runId,
        day,
        number: attended.length + 1,
      })
      .returning();
    return [...attended, ...added];
  }, Effect.orDie);

  /** What the window shows: which gifts are taken, and how many are open. */
  const status = Effect.fnUntraced(function* (player: Player, calendar: KnownCalendar) {
    const attended = yield* attend(player, calendar);
    return {
      taken: new Set(attended.flatMap(({ number, takenAt }) => (takenAt === null ? [] : [number]))),
      // Staff can make a calendar shorter while it is on. The game expects one open day at least
      open: Math.max(1, Math.min(attended.length, calendar.days.length)),
      endsAt: calendar.endsAt,
    };
  });

  const over = (reason: string) => new GameError({ code: GameCode.CalendarOver, reason });

  const find = Effect.fnUntraced(function* (player: Player, key: CalendarKey) {
    if (key.kind === "welcome")
      return (
        (yield* welcomeCalendar(player)) ?? (yield* over("the player is not new, or gets no gifts"))
      );
    const { gameCode } = key;
    const found = (yield* eventCalendars).find(
      ({ runId }) => runId !== null && gameCodeOf({ id: runId }) === gameCode,
    );
    return found ?? (yield* over(`the player's game has no calendar ${gameCode}`));
  });

  /** The lobby asks for it every time it opens, so players do not have to look into the calendar each day. */
  const attendEvents = Effect.fn("Calendars.attendEvents")(function* (player: Player) {
    yield* Effect.forEach(yield* eventCalendars, (calendar) => attend(player, calendar));
  });

  /**
   * At midnight, the game asks this for an open window, and never stops loading if it gets an error. So a calendar that
   * is over still answers.
   */
  const open = Effect.fn("Calendars.open")(function* (player: Player, key: CalendarKey) {
    return yield* status(player, yield* find(player, key));
  });

  /**
   * The lobby stops at an error, so somebody who gets no calendar has none. It stays there if staff switch it off, because
   * the game looks it up again at midnight while its window is open.
   */
  const welcome = Effect.fn("Calendars.welcome")(function* (player: Player) {
    const calendar = yield* welcomeCalendar(player);
    return calendar && (yield* status(player, calendar));
  });

  /** Gives what one day holds. It can be taken at any time after the player opened that day. */
  const claim = Effect.fn("Calendars.claim")(function* (
    player: Player,
    key: CalendarKey,
    number: number,
  ) {
    const calendar = yield* find(player, key);
    if (!calendar.isOn) return yield* over(`${calendar.reason} has ended`);
    const gifts = calendar.days[number - 1];
    const isThisDay = and(rowsOf(player, calendar), eq(calendarAttendance.number, number));
    const [attended] = yield* db
      .select()
      .from(calendarAttendance)
      .where(isThisDay)
      .pipe(Effect.orDie);
    if (gifts === undefined || attended === undefined)
      return yield* refuse(`day ${number} of ${calendar.reason} is not open`);
    if (attended.takenAt !== null)
      return yield* new GameError({
        code: GameCode.AlreadyAttended,
        reason: `day ${number} of ${calendar.reason} is taken`,
      });
    yield* db
      .update(calendarAttendance)
      .set({ takenAt: DateTime.toDateUtc(yield* DateTime.now) })
      .where(isThisDay)
      .pipe(Effect.orDie);
    return yield* rewards.give(player, calendar.tag, gifts, `${calendar.reason}:${number}`);
  });

  /** The last time that a player returned, if they still have time for the gifts of it. */
  const findComeback = Effect.fnUntraced(function* (playerId: number) {
    const [last] = yield* db
      .select()
      .from(comebacks)
      .where(eq(comebacks.playerId, playerId))
      .orderBy(desc(comebacks.returnedAt))
      .limit(1);
    if (last === undefined) return undefined;
    const endsAt = endAfterDays(last.returnedAt, COMEBACK_LASTS);
    return (yield* DateTime.now).epochMilliseconds < endsAt ? { ...last, endsAt } : undefined;
  }, Effect.orDie);

  type FoundComeback = NonNullable<Effect.Success<ReturnType<typeof findComeback>>>;

  const isGiftDue = ({ gifts, lastGiftOn }: FoundComeback, today: string): boolean =>
    gifts < COMEBACK_GIFTS && lastGiftOn !== today;

  /**
   * Notices at a login that a player was away for long, and tells whether there is a gift for them today. Callers must
   * hold the player's row, which still has the login before.
   */
  const comeBack = Effect.fn("Calendars.comeBack")(function* ({ id, lastLoginAt }: Player) {
    const { isOn, daysAway } = (yield* live.current).content.comeback;
    if (!isOn) return false;
    const now = yield* KoreanTime.now;
    const today = KoreanTime.day(now);
    if (daysBetween(dayAt(lastLoginAt.getTime()), today) >= daysAway)
      yield* db
        .insert(comebacks)
        .values({ playerId: id, returnedAt: DateTime.toDateUtc(now) })
        .pipe(Effect.orDie);
    const comeback = yield* findComeback(id);
    return comeback !== undefined && isGiftDue(comeback, today);
  });

  /** Gives a returning player the gift of the day, which the game asks for by itself. */
  const claimComeback = Effect.fn("Calendars.claimComeback")(function* (player: Player) {
    const { isOn } = (yield* live.current).content.comeback;
    const { gifts } = (yield* live.atLogin).content.comeback;
    const comeback = yield* findComeback(player.id);
    if (!isOn || comeback === undefined) return yield* over("the player gets no gifts");
    const today = KoreanTime.day(yield* KoreanTime.now);
    const gift = gifts[comeback.gifts];
    if (gift === undefined || !isGiftDue(comeback, today))
      return yield* new GameError({
        code: GameCode.AlreadyAttended,
        reason: "the gift of today is taken",
      });
    const number = comeback.gifts + 1;
    yield* db
      .update(comebacks)
      .set({ gifts: number, lastGiftOn: today })
      .where(and(eq(comebacks.playerId, player.id), eq(comebacks.returnedAt, comeback.returnedAt)))
      .pipe(Effect.orDie);
    // The game reads the day from the tag of the first reward
    const tag = `comeback-${number}`;
    const given = yield* rewards.give(player, tag, [gift], `comeback:${number}`);
    return {
      number,
      endsAt: comeback.endsAt,
      // It stops at an empty list, such as when all cards are in the mailbox. It does not show 0 points
      given: given.length === 0 ? [rewardView(tag, RewardItem.RhythmPoints, 0)] : given,
    };
  });

  return { attendEvents, open, welcome, claim, comeBack, claimComeback };
});

/** Attendance calendars of events, and the gifts for new and returning players. */
export class Calendars extends Context.Service<Calendars, Effect.Success<typeof make>>()(
  "@sslo/server/attendance/Calendars",
) {
  static readonly layer = Layer.effect(Calendars, make);
}

import { catalogNames } from "@sslo/content/boxes";
import {
  type AttendanceCalendar,
  type CalendarDay,
  type Comeback,
  MOST_IN_CALENDAR_DAY,
  type WelcomeCalendar,
} from "@sslo/content/calendars";
import { describePeriod, type EventRun, gameCodeOf, isRunOf } from "@sslo/content/events";
import { momentOf } from "@sslo/content/koreanDays";
import type { CalendarPrize, PrizeNames } from "@sslo/content/prizes";
import type { Publication } from "./missionNumbers.ts";
import type { Tools } from "./missionTables.ts";
import { calendarLook, nameOfReward, type PassLooks, PRESENT_IN_CALENDAR } from "./rewardLooks.ts";
import {
  change,
  type Columns,
  type Edit,
  NEVER,
  type NewText,
  newText,
  type Row,
  textCode,
} from "./tables.ts";
import { fillPeriod } from "./textBook.ts";

/** The game's numbers for whom a calendar is for. The third kind, play time, never changes. */
export const CALENDAR_TYPE = { event: 0, welcome: 1 } as const;

/** The original calendar for new players: its row in `amt`, and the number of its days in `eat`. */
export const WELCOME = { code: 3, group: 2 };

/** The only row of `cad`. */
export const COMEBACK = 0;

/** The days of our calendars, above those of the original game. They only have to be unique in one publication. */
const FIRST_DAY = 1_001;

/** The texts of one run, by their place among the ten that it has room for. */
const TEXTS = { name: 0, description: 1, help: 2 };

/** New texts about the gifts for new and returning players. */
const FIRST_TEXTS = { welcome: 470_000_000, comeback: 471_000_000 };

const textOf = (run: EventRun, text: keyof typeof TEXTS): number =>
  textCode("event", gameCodeOf(run), TEXTS[text]);

/** The texts of a run, which name its dates. */
export const calendarTexts = (
  run: EventRun,
  { name, description, help }: AttendanceCalendar,
): ReadonlyArray<NewText> => {
  const period = describePeriod(run);
  return [
    newText(textOf(run, "name"), fillPeriod(name, period)),
    newText(textOf(run, "description"), fillPeriod(description, period)),
    newText(textOf(run, "help"), fillPeriod(help, period)),
  ];
};

/** One day with everything it gives. */
const dayRow = (code: number, group: number, day: number, gifts: CalendarDay): Row => {
  const looks = gifts.map(calendarLook);
  const [only, ...others] = looks;
  return {
    code,
    attendanceGroup: group,
    days: day,
    // The window has room for one picture. A tap on a present shows what is in it
    headerIcon: only === undefined || others.length > 0 ? PRESENT_IN_CALENDAR : only.icon,
    // Otherwise the game opens a shop for real money after the window closes
    popupStoreType: false,
    ...Object.fromEntries(
      Array.from({ length: MOST_IN_CALENDAR_DAY }, (_, index) => {
        const look = looks[index];
        return [
          [`rewardIcon${index + 1}`, look?.icon ?? null],
          [`rewardQuantity${index + 1}`, look?.quantity ?? null],
          [`rewardQuantityShow${index + 1}`, look?.isNumberShown ?? null],
        ] as const;
      }).flat(),
    ),
  };
};

/** The words of the original game, which keep their translations as long as nobody changes the numbers. */
const welcomeTexts = ({ days, lasts }: WelcomeCalendar) => ({
  description: {
    english: `Welcoming new players!\nGet total of ${days.length} special gifts during the event period!`,
    korean: `신규 유저 환영의 선물 지급!\n이벤트 기간 동안 총 ${days.length}번의 특별한 선물을 받으세요!`,
  },
  help: {
    english: [
      `※ This event is active only for ${lasts} days from the account creation.`,
      `※ For ${lasts} days, you can redeem each gift through attendance.`,
      "※ Each gift is available once per day, from your first attendance.",
      "※ Gifts are no longer available after the event ends,",
      "please redeem within the event period.",
      "※ If you do not redeem the gift on the day of attendance,",
      "you can redeem anytime later during the event period.",
    ].join("\n"),
    korean: [
      `※ 해당 이벤트는 계정 생성일로부터 ${lasts}일 동안만 진행됩니다.`,
      `※ ${lasts}일 동안 출석을 통해 선물을 획득할 수 있습니다.`,
      "※ 접속한 일자부터 순차적으로 하루 한 번씩 선물을 획득할 수 있습니다.",
      "※ 이벤트가 종료되면 선물을 획득할 수 없으니 기간내에 수령해주시기 바랍니다.",
      "※ 접속한 당일에 선물을 수령하지 않은 경우 이벤트 기간 동안 언제든 획득 가능합니다.",
    ].join("\n"),
  },
});

/** The game puts the number where {0} is. The names of common gifts are texts of the original game. */
const numberedName = (prize: CalendarPrize, names: PrizeNames): string => {
  const name = nameOfReward(prize, names);
  switch (prize.kind) {
    case "currency":
      return `{0} ${name}`;
    case "single_cards":
    case "power_ups":
      return `${name} {0}EA`;
    case "pack":
    case "theme_changer":
      return `${name} {0}`;
    case "card_choice":
      return name;
  }
};

/** What the game calls the kinds of pictures. */
const ICON_TYPES = {
  currency: 0,
  theme_changer: 0,
  single_cards: 1,
  power_ups: 1,
  card_choice: 1,
  pack: 2,
} satisfies Record<CalendarPrize["kind"], number>;

const columnsOf = (
  { gifts }: Comeback,
  names: PrizeNames,
  { texts, passLooks }: Tools & { readonly passLooks: PassLooks },
): Columns => {
  const numberOf = texts.from(FIRST_TEXTS.comeback);
  return Object.fromEntries(
    gifts.flatMap((gift, index) => {
      const { icon, quantity } = passLooks(gift);
      return [
        [`iconType${index + 1}`, ICON_TYPES[gift.kind]],
        [`icon${index + 1}`, icon],
        [`localeName${index + 1}`, numberOf({ english: numberedName(gift, names), korean: null })],
        [`quantity${index + 1}`, quantity],
      ];
    }),
  );
};

/** Adds the calendars that are on or planned, and the gifts for new and returning players if staff switched them on. */
export const calendarEdits = (
  { content, catalog, publishedAt }: Publication,
  tools: Tools & { readonly passLooks: PassLooks },
): ReadonlyArray<Edit> => {
  const open = content.events
    .filter(({ endsAt }) => momentOf(endsAt) > publishedAt)
    .flatMap((run) => {
      const calendar = catalog.events.find((event) => isRunOf(run, event));
      return calendar?.kind === "calendar" ? [{ run, calendar }] : [];
    });
  const { welcome, comeback } = content;
  const days = [
    ...(welcome.isOn ? [{ group: WELCOME.group, days: welcome.days }] : []),
    ...open.map(({ run, calendar }) => ({ group: gameCodeOf(run), days: calendar.days })),
  ].flatMap((calendar) =>
    calendar.days.map((gifts, index) => ({ group: calendar.group, day: index + 1, gifts })),
  );

  const numberOf = tools.texts.from(FIRST_TEXTS.welcome);
  const { description, help } = welcomeTexts(welcome);
  const welcomeColumns: Columns = welcome.isOn
    ? {
        attendanceDescripLocale: numberOf(description),
        description: numberOf(help),
        // When it ends for a player comes with what they have taken
        EndAt: NEVER,
      }
    : {};
  // Not in the edit itself, because that runs after the new texts are collected
  const comebackColumns = comeback.isOn ? columnsOf(comeback, catalogNames(catalog), tools) : {};
  return [
    {
      table: "amt",
      edit: (rows) => [
        ...rows.map((row) => (row.code === WELCOME.code ? change(row, welcomeColumns) : row)),
        ...open.map(({ run }) => ({
          code: gameCodeOf(run),
          attendanceType: CALENDAR_TYPE.event,
          attendanceGroup: gameCodeOf(run),
          playtimeAttendanceCode: null,
          eventPeriod: null,
          attendanceTitleLocale: textOf(run, "name"),
          attendanceDescripLocale: textOf(run, "description"),
          description: textOf(run, "help"),
          StartAt: momentOf(run.startsAt),
          EndAt: momentOf(run.endsAt),
        })),
      ],
    },
    {
      table: "eat",
      edit: (rows) => [
        ...rows.filter((row) => !welcome.isOn || row.attendanceGroup !== WELCOME.group),
        // The game takes the days in the order of this table
        ...days.map(({ group, day, gifts }, index) => dayRow(FIRST_DAY + index, group, day, gifts)),
      ],
    },
    {
      table: "cad",
      edit: (rows) =>
        rows.map((row) => (row.code === COMEBACK ? change(row, comebackColumns) : row)),
    },
  ];
};

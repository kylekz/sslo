import {
  type BoxOption,
  type CardPool,
  PACK_SIZES,
  type PackKind,
  type PowerUp,
  type Prize,
} from "@sslo/content/prizes";
import type { Currency, Grade } from "@sslo/database/types";
import { GRADE } from "../cards/grades.ts";
import { CONCERT_BOXES } from "../cards/odds.ts";

type MakePrize = (quantity: number) => Prize;

const REGULAR: CardPool = { kind: "regular" };
const LIMITED: CardPool = { kind: "limited" };
const ofTheme = (theme: number, artist: number | null = null): CardPool => ({
  kind: "theme",
  theme,
  artist,
});
const ofGroup = (group: number): CardPool => ({ kind: "group", group });
const ofArtist = (artist: number): CardPool => ({ kind: "artist", artist });

const currency =
  (name: Currency): MakePrize =>
  (quantity) => ({ kind: "currency", currency: name, quantity });
const cards =
  (grade: Grade, pool: CardPool = REGULAR): MakePrize =>
  (quantity) => ({ kind: "single_cards", pool, grade, isPrism: false, quantity });
const prismCards =
  (grade: Grade, pool: CardPool = REGULAR): MakePrize =>
  (quantity) => ({ kind: "single_cards", pool, grade, isPrism: true, quantity });
const powerUps =
  (percent: PowerUp): MakePrize =>
  (quantity) => ({ kind: "power_ups", percent, quantity });
const pack =
  (kind: PackKind, pool: CardPool = REGULAR): MakePrize =>
  (quantity) => {
    const size = PACK_SIZES.find((known) => known === quantity);
    if (size === undefined) throw new Error(`there are no packs of ${quantity}`);
    return { kind: "pack", pack: kind, pool, size };
  };
const background =
  (code: number): MakePrize =>
  () => ({ kind: "background", code });
const profileSet =
  (code: number): MakePrize =>
  () => ({ kind: "profile_set", code });
const choice =
  (selector: number): MakePrize =>
  () => ({ kind: "card_choice", selector });
const box =
  (options: ReadonlyArray<BoxOption>): MakePrize =>
  () => ({ kind: "box", options });

/** The numbers of our artists in the retail seed. */
const HEEJIN = 1;
const HYUNJIN = 2;
const HASEUL = 3;
const YEOJIN = 4;
const VIVI = 5;
const KIM_LIP = 6;
const JINSOUL = 7;
const CHOERRY = 8;
const YVES = 9;
const GO_WON = 10;
const OLIVIA_HYE = 11;

/**
 * What the event for a theme gave: a B and an A card of the theme, and an A card of an album. That is the album of the
 * theme, except in two events that promise another one.
 */
const THEME_EVENTS = [
  // Be Honest
  { theme: 5002, b: 1449, a: 1450, album: 5001, albumA: 1459 },
  // Why Not?
  { theme: 4002, b: 1466, a: 1467, album: 4001, albumA: 1476 },
  // HEAT
  { theme: 1002, b: 1484, a: 1485, album: 1001, albumA: 1494 },
  // Flip That
  { theme: 6004, b: 1501, a: 1502, album: 6001, albumA: 1511 },
  // WOW
  { theme: 5003, b: 1550, a: 1551, album: 5001, albumA: 1543 },
  // OOPS!
  { theme: 4003, b: 1560, a: 1561, album: 4001, albumA: 1570 },
  // Dance On My Own
  { theme: 5004, b: 1577, a: 1578, album: 5001, albumA: 1587 },
  // Stylish
  { theme: 1003, b: 1594, a: 1595, album: 1001, albumA: 1604 },
  // So What
  { theme: 3003, b: 1618, a: 1619, album: 3001, albumA: 1628 },
  // Voice
  { theme: 4004, b: 1635, a: 1636, album: 4001, albumA: 1645 },
  // Satellite
  { theme: 2002, b: 1657, a: 1658, album: 2001, albumA: 1667 },
  // Girl Front
  { theme: 20002, b: 1674, a: 1675, album: 20001, albumA: 1684 },
  // Time to Shine
  { theme: 5005, b: 1695, a: 1696, album: 5001, albumA: 1705 },
  // Playback
  { theme: 6005, b: 1715, a: 1716, album: 6001, albumA: 1725 },
  // Hide & Seek
  { theme: 4005, b: 1732, a: 1733, album: 4001, albumA: 1742 },
  // Twilight
  { theme: 12002, b: 1749, a: 1750, album: 12001, albumA: 1759 },
  // Where you at
  { theme: 2003, b: 1819, a: 1820, album: 12001, albumA: 1829 },
  // 365
  { theme: 3004, b: 1836, a: 1837, album: 3001, albumA: 1846 },
  // A Different Night
  { theme: 5006, b: 1853, a: 1854, album: 5001, albumA: 1863 },
  // Valentine Girl
  { theme: 18002, b: 1870, a: 1871, album: 18001, albumA: 1880 },
  // Your Voice
  { theme: 4006, b: 1923, a: 1934, album: 4001, albumA: 1933 },
  // Sonatine
  { theme: 19002, b: 1941, a: 1942, album: 19001, albumA: 1951 },
  // Take me High
  { theme: 1004, b: 1960, a: 1961, album: 1001, albumA: 1970 },
  // Bring the light
  { theme: 6007, b: 1996, a: 1997, album: 6001, albumA: 2006 },
  // My Number 1
  { theme: 3005, b: 2014, a: 2015, album: 3001, albumA: 2024 },
  // Colors
  { theme: 2004, b: 2049, a: 2050, album: 2001, albumA: 2059 },
  // D-1
  { theme: 15002, b: 2085, a: 2086, album: 15001, albumA: 2095 },
  // Universe
  { theme: 4007, b: 2138, a: 2139, album: 4001, albumA: 2148 },
  // Puzzle
  { theme: 14002, b: 2156, a: 2157, album: 14001, albumA: 2166 },
  // Love Letter
  { theme: 13002, b: 2197, a: 2198, album: 13001, albumA: 2207 },
  // I'm so bad
  { theme: 3006, b: 2224, a: 2225, album: 3001, albumA: 2234 },
  // Curiosity
  { theme: 2005, b: 2242, a: 2243, album: 2001, albumA: 2252 },
  // Paint The Town
  { theme: 5007, b: 2260, a: 2261, album: 5001, albumA: 2270 },
  // go my way
  { theme: 6008, b: 2317, a: 2318, album: 5001, albumA: 2327 },
  // Perfect Love
  { theme: 1005, b: 2335, a: 2336, album: 1001, albumA: 2345 },
  // don't mind
  { theme: 4009, b: 2371, a: 2372, album: 4001, albumA: 2381 },
  // that that
  { theme: 6009, b: 2389, a: 2390, album: 6001, albumA: 2399 },
  // The Carol
  { theme: 9002, b: 2407, a: 2408, album: 9001, albumA: 2417 },
  // Who am I
  { theme: 3007, b: 2441, a: 2442, album: 3001, albumA: 2451 },
  // U R
  { theme: 5008, b: 2459, a: 2460, album: 5001, albumA: 2469 },
  // favOriTe
  { theme: 1006, b: 2477, a: 2478, album: 1001, albumA: 2487 },
  // Dam Di Dam
  { theme: 4010, b: 2495, a: 2496, album: 4001, albumA: 2505 },
  // Wing Wing Wing
  { theme: 2006, b: 2539, a: 2540, album: 2001, albumA: 2549 },
  // Hury Hury
  { theme: 5009, b: 2557, a: 2558, album: 5001, albumA: 2567 },
  // Every night
  { theme: 5010, b: 2575, a: 2576, album: 5001, albumA: 2585 },
  // You know you know
  { theme: 1007, b: 2614, a: 2615, album: 1001, albumA: 2624 },
  // Oh my god yes
  { theme: 7002, b: 2643, a: 2644, album: 7001, albumA: 2653 },
  // Under the sky
  { theme: 6010, b: 2688, a: 2689, album: 6001, albumA: 2698 },
  // Four Seasons
  { theme: 3008, b: 2706, a: 2707, album: 3001, albumA: 2716 },
  // My Sunday
  { theme: 10002, b: 2742, a: 2743, album: 10001, albumA: 2752 },
  // Rosy
  { theme: 17002, b: 2760, a: 2761, album: 17001, albumA: 2770 },
  // I'll Be There
  { theme: 8002, b: 2724, a: 2725, album: 8001, albumA: 2734 },
  // My one & only
  { theme: 16002, b: 2805, a: 2806, album: 16001, albumA: 2822 },
  // I like it like that
  { theme: 4011, b: 2862, a: 2863, album: 4001, albumA: 2872 },
  // I Need You
  { theme: 11002, b: 2899, a: 2900, album: 11001, albumA: 2917 },
  // Starlight
  { theme: 4012, b: 2927, a: 2928, album: 4001, albumA: 2937 },
  // Only you love
  { theme: 1008, b: 2947, a: 2948, album: 1001, albumA: 2957 },
  // Make you mine
  { theme: 1009, b: 2971, a: 2972, album: 1001, albumA: 2981 },
  // Wanna go
  { theme: 2007, b: 2995, a: 2996, album: 2001, albumA: 3005 },
];

/** What each birthday gave: cards and packs of the member, and a profile picture. */
const BIRTHDAYS = [
  { artist: KIM_LIP, b: 1770, pack: 1771, picture: 25_020 },
  { artist: YVES, b: 2130, pack: 2131, picture: 25_036 },
  { artist: CHOERRY, b: 2189, pack: 2190, picture: 25_042 },
  { artist: JINSOUL, b: 2215, pack: 2216, picture: 25_044 },
  { artist: HASEUL, b: 2433, pack: 2434, picture: 25_055 },
  { artist: HEEJIN, b: 2661, pack: 2662, picture: 25_069 },
  { artist: YEOJIN, b: 2830, pack: 2831, picture: 25_078 },
  { artist: OLIVIA_HYE, b: 2838, pack: 2839, picture: 25_075 },
  { artist: HYUNJIN, b: 2846, pack: 2847, picture: 25_072 },
  { artist: GO_WON, b: 2854, pack: 2855, picture: 25_081 },
  { artist: VIVI, b: 2945, pack: 2946, picture: 25_085 },
];

/** Each wallpaper is one product, in the same order: 80,011 sold the wallpaper 1,012. */
const FIRST_BACKGROUND_PRODUCT = 80_000;
const FIRST_BACKGROUND = 1001;
const BACKGROUNDS = 76;

/** The numbers in the tables of missions and the league. They differ from the ones in a reply. */
const BY_ITEM: ReadonlyMap<number, MakePrize> = new Map([
  [2, currency("diamond")],
  [4, currency("rhythm_point")],
  [6, currency("headphone")],
  [8, pack("normal")],
  [11, cards(GRADE.B)],
  [12, cards(GRADE.A)],
  [13, cards(GRADE.S)],
  [14, cards(GRADE.R)],
  [22, pack("prism")],
  [26, prismCards(GRADE.C)],
  [27, prismCards(GRADE.B)],
  [28, prismCards(GRADE.A)],
  [29, prismCards(GRADE.S)],
  [30, prismCards(GRADE.R)],
  [68, powerUps(100)],
  [69, powerUps(70)],
  [70, powerUps(50)],
  [71, powerUps(30)],
  [76, pack("premium")],
  [77, pack("premium")],
  [78, pack("premium")],
  // One event gave an A card of each album
  [1073, cards(GRADE.A, ofGroup(6001))],
  [1074, cards(GRADE.A, ofGroup(5001))],
  [1075, cards(GRADE.A, ofGroup(4001))],
  [1076, cards(GRADE.A, ofGroup(3001))],
  [1077, cards(GRADE.A, ofGroup(2001))],
  [1078, cards(GRADE.A, ofGroup(1001))],
  [1079, cards(GRADE.A, ofGroup(18_001))],
  [1080, cards(GRADE.A, ofGroup(19_001))],
  [1081, cards(GRADE.A, ofGroup(20_001))],
  [1082, cards(GRADE.A, ofGroup(21_001))],
  [1529, cards(GRADE.C, LIMITED)],
  [1534, prismCards(GRADE.S)],
  [1605, pack("premium", LIMITED)],
  // The English names of the next ones leave out that they are prism cards. The Korean names and the pictures have it
  [1650, prismCards(GRADE.A, LIMITED)],
  [1685, prismCards(GRADE.B, LIMITED)],
  [1686, prismCards(GRADE.A, LIMITED)],
  [1785, prismCards(GRADE.R, LIMITED)],
  [1907, prismCards(GRADE.R, LIMITED)],
  [2035, prismCards(GRADE.R, LIMITED)],
  [2105, prismCards(GRADE.R, LIMITED)],
  [2294, prismCards(GRADE.R, LIMITED)],
  [2517, prismCards(GRADE.R, LIMITED)],
  [2595, cards(GRADE.R, LIMITED)],
  [2675, prismCards(GRADE.R, LIMITED)],
  [3048, pack("prism", LIMITED)],
  [3049, pack("prism", LIMITED)],
  [40_035, box(CONCERT_BOXES.goods)],
  [40_036, box(CONCERT_BOXES.lightStick)],
  [40_037, box(CONCERT_BOXES.gift)],
  [40_038, box(CONCERT_BOXES.cd)],
  [40_043, box(CONCERT_BOXES.ticket)],
  ...THEME_EVENTS.flatMap(({ theme, b, a, album, albumA }): ReadonlyArray<[number, MakePrize]> => [
    [b, cards(GRADE.B, ofTheme(theme))],
    [a, cards(GRADE.A, ofTheme(theme))],
    [albumA, cards(GRADE.A, ofGroup(album))],
  ]),
  ...BIRTHDAYS.flatMap(
    ({ artist, b, pack: packItem, picture }): ReadonlyArray<[number, MakePrize]> => [
      [b, cards(GRADE.B, ofArtist(artist))],
      [packItem, pack("normal", ofArtist(artist))],
      [picture, profileSet(picture)],
    ],
  ),
  ...Array.from({ length: BACKGROUNDS }, (_, index): [number, MakePrize] => [
    FIRST_BACKGROUND_PRODUCT + index,
    background(FIRST_BACKGROUND + index),
  ]),
]);

/** Pale Blue Dot, whose cards were only in the first star pass. */
const PASS_THEME = 6002;
/** The members in the order of their pictures in that pass: 1630 to 1640, and 1641 to 1651 for prism cards. */
const PASS_MEMBERS = [
  HEEJIN,
  HYUNJIN,
  HASEUL,
  YEOJIN,
  VIVI,
  KIM_LIP,
  JINSOUL,
  CHOERRY,
  YVES,
  GO_WON,
  OLIVIA_HYE,
];

/** The attendance calendars and star passes only name a picture. These are the pictures and what they show. */
const BY_ICON: ReadonlyMap<number, MakePrize> = new Map([
  [201, currency("rhythm_point")],
  [202, currency("diamond")],
  [203, cards(GRADE.C)],
  [204, cards(GRADE.B)],
  [205, cards(GRADE.A)],
  [206, cards(GRADE.S)],
  [207, cards(GRADE.R)],
  [209, pack("normal")],
  [210, pack("normal")],
  [211, pack("normal")],
  [213, pack("premium")],
  [214, pack("premium")],
  [215, pack("premium")],
  [217, pack("prism")],
  [240, powerUps(10)],
  [241, powerUps(30)],
  [242, powerUps(50)],
  [243, powerUps(70)],
  [244, powerUps(100)],
  [1317, powerUps(50)],
  [1321, prismCards(GRADE.B, LIMITED)],
  [1323, prismCards(GRADE.A, LIMITED)],
  [1500, currency("diamond")],
  [1501, currency("rhythm_point")],
  [1506, cards(GRADE.S)],
  [1508, cards(GRADE.B)],
  [1509, cards(GRADE.C)],
  [1511, prismCards(GRADE.S)],
  [1512, prismCards(GRADE.A)],
  [1516, pack("premium")],
  [1517, pack("prism")],
  [1518, pack("prism")],
  [1519, powerUps(50)],
  [1520, powerUps(70)],
  [1521, pack("premium")],
  [1522, cards(GRADE.B, LIMITED)],
  ...PASS_MEMBERS.flatMap((artist, index): ReadonlyArray<[number, MakePrize]> => [
    [1630 + index, cards(GRADE.A, ofTheme(PASS_THEME, artist))],
    [1641 + index, prismCards(GRADE.A, ofTheme(PASS_THEME, artist))],
  ]),
  [1652, profileSet(25_001)],
  [1685, prismCards(GRADE.A)],
  [1686, prismCards(GRADE.S)],
  [1687, prismCards(GRADE.R)],
  [1688, prismCards(GRADE.R, LIMITED)],
  [1724, prismCards(GRADE.S, LIMITED)],
]);

/** The pictures of a choice between cards. The texts for it differ in each star pass. */
const CHOICE_ICONS: ReadonlySet<number> = new Set([1305, 1307]);
const CHOICE_OF_PASS: ReadonlyMap<number, MakePrize> = new Map([
  [4, choice(2034)],
  [5, choice(30_030)],
  [6, choice(30_047)],
  [7, choice(30_048)],
  [8, choice(30_052)],
  [9, choice(30_053)],
  [10, choice(30_058)],
]);

/** The gifts for returning players have a text for each reward, and pictures that do not always fit it. */
const BY_NAME: ReadonlyMap<number, MakePrize> = new Map([
  [36_013_201, currency("diamond")],
  [36_013_202, currency("rhythm_point")],
  [36_013_212, pack("premium")],
]);

const make = (prize: MakePrize | undefined, what: string, quantity: number): Prize => {
  if (prize === undefined) throw new Error(`no prize is known for ${what}`);
  return prize(quantity);
};

/** For the daily and weekly missions, and the league. */
export const prizeByItem = (item: number, quantity: number): Prize =>
  make(BY_ITEM.get(item), `item ${item}`, quantity);

/** The event for "You know you know" has the number of another wallpaper than its text and picture show. */
const CORRECTED_MISSIONS: ReadonlyMap<number, number> = new Map([[2014, 80_062]]);

export const prizeOfEventMission = (mission: {
  readonly code: number;
  readonly item: number;
  readonly rewardQuantity: number;
}): Prize =>
  prizeByItem(CORRECTED_MISSIONS.get(mission.code) ?? mission.item, mission.rewardQuantity);

/** For the attendance calendars and play time. */
export const prizeByIcon = (icon: number, quantity: number): Prize =>
  make(BY_ICON.get(icon), `picture ${icon}`, quantity);

/** For both sides of a star pass. */
export const prizeOfPass = (pass: number, icon: number, quantity: number): Prize =>
  CHOICE_ICONS.has(icon)
    ? make(CHOICE_OF_PASS.get(pass), `the choice in star pass ${pass}`, quantity)
    : prizeByIcon(icon, quantity);

/** For returning players, by the number of the text. */
export const prizeByName = (name: number, quantity: number): Prize =>
  make(BY_NAME.get(name), `text ${name}`, quantity);

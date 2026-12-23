/** Limited themes that came out together. The same packs sell the cards of all of them. */
export type Release = {
  readonly themes: readonly [number, ...ReadonlyArray<number>];
  /** The shop offers that sold them, which still have the right pictures and texts. */
  readonly offers: { readonly ten: number; readonly one: number };
};

/** Never had offers of its own, so it borrows the only pictures that do not show a theme. */
export const PALE_BLUE_DOT = 6002;

/** Every limited theme in the game's files. */
export const RELEASES: ReadonlyArray<Release> = [
  // HEAT
  { themes: [1002], offers: { ten: 95, one: 96 } },
  // Stylish
  { themes: [1003], offers: { ten: 207, one: 208 } },
  // Take me High
  { themes: [1004], offers: { ten: 611, one: 612 } },
  // Perfect Love
  { themes: [1005], offers: { ten: 1051, one: 1052 } },
  // You know you know
  { themes: [1007], offers: { ten: 1370, one: 1371 } },
  // Only you love
  { themes: [1008], offers: { ten: 1811, one: 1812 } },
  // Make you mine
  { themes: [1009], offers: { ten: 1828, one: 1829 } },
  // Satellite
  { themes: [2002], offers: { ten: 292, one: 293 } },
  // Where you at
  { themes: [2003], offers: { ten: 457, one: 458 } },
  // Colors
  { themes: [2004], offers: { ten: 713, one: 714 } },
  // Curiosity
  { themes: [2005], offers: { ten: 926, one: 927 } },
  // Wanna go
  { themes: [2007], offers: { ten: 1863, one: 1864 } },
  // So What
  { themes: [3003], offers: { ten: 256, one: 257 } },
  // 365
  { themes: [3004], offers: { ten: 471, one: 472 } },
  // My Number 1
  { themes: [3005], offers: { ten: 696, one: 697 } },
  // I'm so bad
  { themes: [3006], offers: { ten: 909, one: 910 } },
  // Who am I
  { themes: [3007], offers: { ten: 1156, one: 1157 } },
  // Four Seasons
  { themes: [3008], offers: { ten: 1497, one: 1498 } },
  // Why Not?
  { themes: [4002], offers: { ten: 81, one: 82 } },
  // OOPS!
  { themes: [4003], offers: { ten: 179, one: 180 } },
  // Voice
  { themes: [4004], offers: { ten: 270, one: 271 } },
  // Hide & Seek
  { themes: [4005], offers: { ten: 368, one: 369 } },
  // Your Voice
  { themes: [4006], offers: { ten: 571, one: 572 } },
  // Universe
  { themes: [4007], offers: { ten: 822, one: 823 } },
  // don't mind
  { themes: [4009], offers: { ten: 1086, one: 1087 } },
  // Dam Di Dam
  { themes: [4010], offers: { ten: 1208, one: 1209 } },
  // I like it like that
  { themes: [4011], offers: { ten: 1654, one: 1655 } },
  // Starlight
  { themes: [4012], offers: { ten: 1759, one: 1760 } },
  // Be Honest
  { themes: [5002], offers: { ten: 67, one: 68 } },
  // WOW
  { themes: [5003], offers: { ten: 165, one: 166 } },
  // Dance On My Own
  { themes: [5004], offers: { ten: 193, one: 194 } },
  // Time to Shine
  { themes: [5005], offers: { ten: 320, one: 321 } },
  // A Different Night
  { themes: [5006], offers: { ten: 492, one: 493 } },
  // Paint The Town
  { themes: [5007], offers: { ten: 943, one: 944 } },
  // U R
  { themes: [5008], offers: { ten: 1173, one: 1174 } },
  // Hury Hury
  { themes: [5009], offers: { ten: 1299, one: 1300 } },
  // Every night
  { themes: [5010], offers: { ten: 1316, one: 1317 } },
  // Pale Blue Dot
  { themes: [6002], offers: { ten: 1828, one: 1829 } },
  // Flip That
  { themes: [6004], offers: { ten: 109, one: 110 } },
  // Playback
  { themes: [6005], offers: { ten: 354, one: 355 } },
  // Bring the light
  { themes: [6007], offers: { ten: 646, one: 647 } },
  // go my way
  { themes: [6008], offers: { ten: 1034, one: 1035 } },
  // Under the sky
  { themes: [6010], offers: { ten: 1480, one: 1481 } },
  // Oh my god yes, VIVID MIX
  { themes: [7002, 7003], offers: { ten: 1387, one: 1388 } },
  // I'll Be There, Baby Cat
  { themes: [8002, 8003], offers: { ten: 1584, one: 1585 } },
  // The Carol, Hasuli
  { themes: [9002, 9003], offers: { ten: 1121, one: 1122 } },
  // My Sunday, Kong
  { themes: [10002, 10003], offers: { ten: 1514, one: 1515 } },
  // I Need You, ViVi WAY
  { themes: [11002, 11003], offers: { ten: 1776, one: 1777 } },
  // Twilight, Queen Lip
  { themes: [12002, 12003], offers: { ten: 382, one: 383 } },
  // Love Letter, Jindori
  { themes: [13002, 13003], offers: { ten: 874, one: 875 } },
  // Puzzle, Cherry
  { themes: [14002, 14003], offers: { ten: 839, one: 840 } },
  // D-1, Baby Apple
  { themes: [15002, 15003], offers: { ten: 748, one: 749 } },
  // My one & only, My Fairy
  { themes: [16002, 16003], offers: { ten: 1619, one: 1620 } },
  // Rosy, Olivia Honey
  { themes: [17002, 17003], offers: { ten: 1549, one: 1550 } },
  // Valentine Girl
  { themes: [18002], offers: { ten: 506, one: 507 } },
  // Sonatine
  { themes: [19002], offers: { ten: 593, one: 594 } },
  // Girl Front
  { themes: [20002], offers: { ten: 306, one: 307 } },
];

/** A release is known by the code of its first theme. */
export const releaseByTheme: ReadonlyMap<number, Release> = new Map(
  RELEASES.map((release) => [release.themes[0], release]),
);

/** The codes of a group, unit or member all start with the same number. */
export const isSameGroup = (theme: number, other: number): boolean =>
  Math.trunc(theme / 1000) === Math.trunc(other / 1000);

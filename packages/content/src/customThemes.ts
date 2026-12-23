/**
 * Themes made in the admin panel get numbers above everything in the game's files. The game stores them as whole
 * numbers of 32 bits.
 */
export const FIRST_CUSTOM_THEME = 50_001;

export const isCustomTheme = (code: number): boolean => code >= FIRST_CUSTOM_THEME;

const CARDS_PER_THEME = 100;

/** The number of a new card. `position` counts the members of the group from 0. */
export const customCardCode = (theme: number, position: number, isPrism: boolean): number =>
  theme * CARDS_PER_THEME + position * 2 + (isPrism ? 1 : 0);

/** The game copies pictures into slots of these sizes, and may crash on any other. */
export const PICTURE_SIZES = {
  smallCard: { width: 85, height: 120 },
  largeCard: { width: 226, height: 318 },
  smallName: { width: 149, height: 22 },
  largeName: { width: 233, height: 45 },
  shopPack: { width: 230, height: 200 },
  shopBackdrop: { width: 236, height: 478 },
} as const;
export type PictureKind = keyof typeof PICTURE_SIZES;

/** Where an uploaded picture is, below the address the game downloads its files from. */
export const customPicturePath = (hash: string): string => `/custom/${hash}.png`;

/** The game adds its language to the names of shop pictures. Ours are the same in all of them. */
export const customPictureHash = (path: string): string | undefined =>
  /^\/custom\/([0-9a-f]{64})(?:_enUS|_koKR)?\.png$/.exec(path)?.[1];

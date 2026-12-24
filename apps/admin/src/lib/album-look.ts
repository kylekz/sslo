import { draw, withPicture } from "@/lib/pictures";

/** How light a colour is to the eye, from 0 to 1. */
const lightnessOf = ([red, green, blue]: ReadonlyArray<number>): number =>
  ((red ?? 0) * 0.299 + (green ?? 0) * 0.587 + (blue ?? 0) * 0.114) / 255;

const toHex = (colour: ReadonlyArray<number>): string =>
  `#${colour.map((part) => Math.round(part).toString(16).padStart(2, "0")).join("")}`;

/** White text can be read on everything darker than this. */
const LIGHT = 0.6;

const toParts = (colour: string): ReadonlyArray<number> =>
  [1, 3, 5].map((start) => Number.parseInt(colour.slice(start, start + 2), 16));

export const textColourOn = (colour: string): string =>
  lightnessOf(toParts(colour)) > LIGHT ? "#222222" : "#ffffff";

/** Colours are sorted into this many kinds, such as red, orange and yellow. */
const HUES = 18;

/** Below this, a picture is as good as black and white. */
const COLOURFUL = 0.05;

/** Where a colour is on the colour wheel, from 0 to 1. */
const hueOf = (red: number, green: number, blue: number, spread: number): number => {
  const highest = Math.max(red, green, blue);
  if (highest === red) return ((green - blue) / spread / 6 + 1) % 1;
  return highest === green ? ((blue - red) / spread + 2) / 6 : ((red - green) / spread + 4) / 6;
};

/** The strongest colour of a picture. The average of all colours would be a greyish brown for almost every photo. */
const strongestColour = (pixels: Uint8ClampedArray): ReadonlyArray<number> => {
  const kinds = Array.from({ length: HUES }, () => ({ weight: 0, sum: [0, 0, 0] }));
  const all = [0, 0, 0];
  for (let index = 0; index < pixels.length; index += 4) {
    const [red = 0, green = 0, blue = 0] = pixels.subarray(index, index + 3);
    [red, green, blue].forEach((part, place) => (all[place] = (all[place] ?? 0) + part));
    const highest = Math.max(red, green, blue);
    const spread = highest - Math.min(red, green, blue);
    if (spread === 0) continue;
    // Strong and light colours count most, dark ones hardly at all
    const weight = (spread / highest) * (highest / 255) ** 2;
    const kind = kinds[Math.floor(hueOf(red, green, blue, spread) * HUES) % HUES];
    if (kind === undefined) continue;
    kind.weight += weight;
    kind.sum = kind.sum.map((sum, place) => sum + weight * ([red, green, blue][place] ?? 0));
  }
  const count = pixels.length / 4;
  const strongest = kinds.reduce((best, kind) => (kind.weight > best.weight ? kind : best));
  return strongest.weight / count < COLOURFUL
    ? all.map((sum) => sum / count)
    : strongest.sum.map((sum) => sum / strongest.weight);
};

/** How many pixels a side has for finding the colour. */
const SMALL = 48;

/** The picture of an album for the list of songs, with a colour from it for the place behind the song. */
export const albumLook = (file: File) =>
  withPicture(file, async (picture) => {
    const side = Math.min(picture.width, picture.height);
    const square = [(picture.width - side) / 2, (picture.height - side) / 2, side, side] as const;
    const image = await draw("album", (context, width, height) => {
      context.imageSmoothingQuality = "high";
      context.drawImage(picture, ...square, 0, 0, width, height);
    });
    const context = new OffscreenCanvas(SMALL, SMALL).getContext("2d");
    if (context === null) throw new Error("this browser cannot draw");
    context.imageSmoothingQuality = "high";
    context.drawImage(picture, ...square, 0, 0, SMALL, SMALL);
    const colour = toHex(strongestColour(context.getImageData(0, 0, SMALL, SMALL).data));
    return { picture: image, colour, textColour: textColourOn(colour) };
  });

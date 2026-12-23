import { GRADE_LETTERS, type GradeLetter } from "@sslo/content/catalog";
import { type EdgeSize, PICTURE_SIZES } from "@sslo/content/pictures";
import { draw } from "./pictures";

type Box = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

/** Where the card is within its edges. Around it is room for things that stick out. */
export const CARD = {
  largeEdge: { x: 22, y: 21, width: 226, height: 318 },
  smallEdge: { x: 15.5, y: 18, width: 85, height: 120 },
} as const satisfies Record<string, Box>;

/** Where the original edges have the letter of the grade, together with its glow. */
const LETTER = {
  largeEdge: { x: 20, y: 17, width: 100, height: 92 },
  smallEdge: { x: 10, y: 11, width: 48, height: 44 },
} as const satisfies Record<string, Box>;

/** The first of five empty stars. The game fills them as the card levels up. */
const EMPTY_STAR = { x: 38, y: 163, width: 36, height: 33 };
const STARS = 5;
const STAR_DISTANCE = 29;

/** Cards of grade R go up to level 99, so they have a single star with a number next to it. */
const GOLD_STAR = {
  largeEdge: { x: 34, y: 239, width: 47, height: 49 },
  smallEdge: { x: 19, y: 114, width: 22, height: 20 },
} as const satisfies Record<string, Box>;

/** Dark bands behind the stars and the names, so that both are readable on any photo. */
const BANDS = {
  largeEdge: { top: 66, bottom: 84 },
  smallEdge: { top: 0, bottom: 31 },
};

/** The light that rises from the bottom of better cards. */
const GLOW = {
  C: "rgb(120 120 120 / 0%)",
  B: "rgb(226 88 34 / 35%)",
  A: "rgb(140 130 240 / 45%)",
  S: "rgb(255 180 0 / 45%)",
  R: "rgb(160 60 255 / 55%)",
} satisfies Record<GradeLetter, string>;

type Kind = keyof typeof CARD;

const loadPixels = async (address: string, kind: Kind): Promise<Uint8ClampedArray> => {
  const response = await fetch(address);
  const picture = await createImageBitmap(await response.blob());
  const { width, height } = PICTURE_SIZES[kind];
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (context === null) throw new Error("this browser cannot draw");
  context.drawImage(picture, 0, 0);
  picture.close();
  return context.getImageData(0, 0, width, height).data;
};

const median = (values: ReadonlyArray<number>): number =>
  values.toSorted((one, other) => one - other)[Math.floor(values.length / 2)] ?? 0;

/** How far a pixel can be from the median and still count as the same, out of 255. */
const TOLERANCE = 28;

/**
 * Finds what several edges have in common within a box: a letter or a star, which are the same in all of them. Their
 * borders differ, so those disappear.
 */
const commonPart = (pictures: ReadonlyArray<Uint8ClampedArray>, kind: Kind, box: Box) => {
  const { width, height } = PICTURE_SIZES[kind];
  const common = new ImageData(width, height);
  for (let y = box.y; y < box.y + box.height; y++) {
    for (let x = box.x; x < box.x + box.width; x++) {
      const index = (y * width + x) * 4;
      // Transparent pixels can have any colour, so each one counts by how visible it is
      const visible = pictures.map((pixels) => {
        const alpha = pixels[index + 3] ?? 0;
        return [0, 1, 2]
          .map((channel) => ((pixels[index + channel] ?? 0) * alpha) / 255)
          .concat(alpha);
      });
      const middle = [0, 1, 2, 3].map((channel) =>
        median(visible.map((pixel) => pixel[channel] ?? 0)),
      );
      const alpha = middle[3] ?? 0;
      const agreeing = visible.filter((pixel) =>
        middle.every((value, channel) => Math.abs((pixel[channel] ?? 0) - value) < TOLERANCE),
      ).length;
      if (alpha === 0 || agreeing <= pictures.length * 0.6) continue;
      for (const channel of [0, 1, 2])
        common.data[index + channel] = ((middle[channel] ?? 0) * 255) / alpha;
      common.data[index + 3] = alpha;
    }
  }
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext("2d")?.putImageData(common, 0, 0);
  return canvas;
};

/** The dark band behind a letter is also the same everywhere, but every edge gets a band of its own. */
const withoutShade = (part: OffscreenCanvas) => {
  const context = part.getContext("2d");
  if (context === null) return part;
  const pixels = context.getImageData(0, 0, part.width, part.height);
  for (let index = 0; index < pixels.data.length; index += 4) {
    const [red = 0, green = 0, blue = 0, alpha = 0] = pixels.data.subarray(index, index + 4);
    if (alpha < 130 && Math.max(red, green, blue) < 70) pixels.data[index + 3] = 0;
  }
  context.putImageData(pixels, 0, 0);
  return part;
};

/** Original edges whose borders leave the letters and stars free. */
const SAMPLES = [10, 12, 13, 22, 26, 29, 40];

export type EdgeSource = {
  readonly code: number;
  readonly pictures: ReadonlyArray<{ readonly grade: GradeLetter; readonly picture: string }>;
};

/** Collects the letters and stars for all grades from the edges of the original game. */
export const loadLetters = async (edges: ReadonlyArray<EdgeSource>) => {
  const samples = edges.filter(({ code }) => SAMPLES.includes(code));
  const letters = await Promise.all(
    GRADE_LETTERS.map(async (grade) => {
      const addresses = samples.flatMap(({ pictures }) =>
        pictures.filter((entry) => entry.grade === grade).map(({ picture }) => picture),
      );
      const load = async (size: EdgeSize, kind: Kind) => {
        const pixels = await Promise.all(
          addresses.map((address) => loadPixels(address.replace("_Large", `_${size}`), kind)),
        );
        return {
          letter: withoutShade(commonPart(pixels, kind, LETTER[kind])),
          star: commonPart(pixels, kind, grade === "R" ? GOLD_STAR[kind] : EMPTY_STAR),
        };
      };
      const [largeEdge, smallEdge] = await Promise.all([
        load("Large", "largeEdge"),
        load("Small", "smallEdge"),
      ]);
      return [grade, { largeEdge, smallEdge }] as const;
    }),
  );
  return new Map(letters);
};
export type Letters = Awaited<ReturnType<typeof loadLetters>>;

/** A border made of two colours, or a picture of one with an empty middle. */
export type Border = { readonly from: string; readonly to: string } | ImageBitmap;

const copy = (context: CanvasRenderingContext2D, source: OffscreenCanvas, box: Box, y = box.y) =>
  context.drawImage(source, box.x, box.y, box.width, box.height, box.x, y, box.width, box.height);

const paintBorder = (context: CanvasRenderingContext2D, border: Border, card: Box) => {
  if (border instanceof ImageBitmap) {
    // Uploaded borders have the size of large edges, where the card is at another place
    const { largeEdge } = CARD;
    const scale = card.width / largeEdge.width;
    const { width, height } = PICTURE_SIZES.largeEdge;
    context.drawImage(
      border,
      card.x - largeEdge.x * scale,
      card.y - largeEdge.y * scale,
      width * scale,
      height * scale,
    );
    return;
  }
  const line = card.width / 24;
  const colours = context.createLinearGradient(
    card.x,
    card.y,
    card.x + card.width,
    card.y + card.height,
  );
  colours.addColorStop(0, border.from);
  colours.addColorStop(1, border.to);
  context.save();
  context.strokeStyle = colours;
  context.lineWidth = line;
  context.shadowColor = "rgb(0 0 0 / 40%)";
  context.shadowBlur = line;
  context.beginPath();
  context.roundRect(
    card.x + line / 2,
    card.y + line / 2,
    card.width - line,
    card.height - line,
    card.width / 20,
  );
  context.stroke();
  context.restore();
};

const paintEdge =
  (border: Border, grade: GradeLetter, letters: Letters, kind: Kind, size: EdgeSize) =>
  (context: CanvasRenderingContext2D) => {
    const card = CARD[kind];
    const bottom = card.y + card.height;
    const parts = letters.get(grade)?.[kind];
    if (parts === undefined) throw new Error("the letters are missing");
    context.imageSmoothingQuality = "high";
    context.save();
    context.beginPath();
    context.roundRect(card.x, card.y, card.width, card.height, card.width / 20);
    context.clip();
    if (size !== "Collection") {
      const { top, bottom: band } = BANDS[kind];
      const shade = context.createLinearGradient(card.x, 0, card.x + card.width, 0);
      shade.addColorStop(0, "rgb(0 0 0 / 15%)");
      shade.addColorStop(1, "rgb(0 0 0 / 50%)");
      context.fillStyle = shade;
      context.fillRect(card.x, card.y, card.width, top);
      context.fillStyle = "rgb(0 0 0 / 80%)";
      context.fillRect(card.x, bottom - band, card.width, band);
    }
    const glow = context.createLinearGradient(0, bottom - card.height / 2, 0, bottom);
    glow.addColorStop(0, "rgb(0 0 0 / 0%)");
    glow.addColorStop(1, GLOW[grade]);
    context.fillStyle = glow;
    context.fillRect(card.x, bottom - card.height / 2, card.width, card.height / 2);
    context.restore();

    paintBorder(context, border, card);
    copy(context, parts.letter, LETTER[kind]);
    if (grade === "R") {
      if (size !== "Collection") copy(context, parts.star, GOLD_STAR[kind]);
    } else if (kind === "largeEdge") {
      for (let star = 0; star < STARS; star++)
        copy(context, parts.star, EMPTY_STAR, EMPTY_STAR.y + star * STAR_DISTANCE);
    }
  };

/** Draws the edges of one grade in all sizes. */
export const edgePictures = async (border: Border, grade: GradeLetter, letters: Letters) => {
  const [Large, Small, Collection] = await Promise.all([
    draw("largeEdge", paintEdge(border, grade, letters, "largeEdge", "Large")),
    draw("smallEdge", paintEdge(border, grade, letters, "smallEdge", "Small")),
    draw("smallEdge", paintEdge(border, grade, letters, "smallEdge", "Collection")),
  ]);
  return { Large, Small, Collection } satisfies Record<EdgeSize, File>;
};

/** Brings a finished picture of one grade to all sizes, without adding anything to it. */
export const ownEdgePictures = async (picture: ImageBitmap) => {
  const paint = (kind: Kind) =>
    draw(kind, (context) => {
      context.imageSmoothingQuality = "high";
      paintBorder(context, picture, CARD[kind]);
    });
  const [Large, small] = await Promise.all([paint("largeEdge"), paint("smallEdge")]);
  return { Large, Small: small, Collection: small } satisfies Record<EdgeSize, File>;
};

/** Shows designers where the card is, at four times the size of the game. */
export const edgeTemplate = async (): Promise<Blob> => {
  const scale = 4;
  const { width, height } = PICTURE_SIZES.largeEdge;
  const canvas = new OffscreenCanvas(width * scale, height * scale);
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("this browser cannot draw");
  context.scale(scale, scale);
  const { x, y, width: cardWidth, height: cardHeight } = CARD.largeEdge;
  context.strokeStyle = "rgb(255 0 128)";
  context.lineWidth = 1;
  context.strokeRect(x, y, cardWidth, cardHeight);
  context.setLineDash([4, 4]);
  context.strokeRect(x + 10, y + 10, cardWidth - 20, cardHeight - 20);
  return canvas.convertToBlob();
};

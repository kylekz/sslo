import { GRADE_LETTERS, type GradeLetter } from "@sslo/content/catalog";
import { type EdgeSize, PICTURE_SIZES } from "@sslo/content/pictures";
import { draw } from "./pictures";

type Box = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

/**
 * Where the card is within its edges. Around it is room for things that stick out. The game stretches the photos of
 * small cards a little, so there the card is larger than its photo. Measured in the original edges.
 */
export const CARD = {
  largeEdge: { x: 22, y: 21, width: 226, height: 318 },
  smallEdge: { x: 11, y: 12, width: 94, height: 132 },
} as const satisfies Record<string, Box>;

/** Where the original edges have the letter of the grade. */
const LETTER = {
  largeEdge: { x: 20, y: 17, width: 100, height: 92 },
  smallEdge: { x: 10, y: 11, width: 48, height: 44 },
} as const satisfies Record<string, Box>;

/** The part of the photo that the letter and its glow are on. No original border reaches this far in. */
const GLOW_AREA = {
  largeEdge: { x: 38, y: 38, width: 132, height: 92 },
  smallEdge: { x: 24, y: 27, width: 56, height: 39 },
} as const satisfies Record<string, Box>;

/** The first of five empty stars. The game fills them as the card levels up. */
const EMPTY_STAR = { x: 38, y: 163, width: 36, height: 33 };
const STARS = 5;
const STAR_DISTANCE = 29;

/** Cards of grade R go up to level 50, so they have a single star with a number next to it. */
const GOLD_STAR = {
  largeEdge: { x: 34, y: 239, width: 47, height: 49 },
  smallEdge: { x: 19, y: 114, width: 22, height: 20 },
} as const satisfies Record<string, Box>;

/** Dark bands behind the stars and the names, so that both are readable on any photo. */
const BANDS = {
  largeEdge: { top: 66, bottom: 84, darkness: 0.8 },
  smallEdge: { top: 0, bottom: 29, darkness: 0.6 },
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

type Pixel = readonly [red: number, green: number, blue: number, alpha: number];

const median = (values: ReadonlyArray<number>): number =>
  values.toSorted((one, other) => one - other)[Math.floor(values.length / 2)] ?? 0;

/** Transparent pixels can have any colour, so each colour counts by how visible it is. */
const visiblePixel = (pixels: Uint8ClampedArray, index: number): Pixel => {
  const [red = 0, green = 0, blue = 0, alpha = 0] = pixels.subarray(index, index + 4);
  return [(red * alpha) / 255, (green * alpha) / 255, (blue * alpha) / 255, alpha];
};

const middleOf = (pixels: ReadonlyArray<Pixel>): Pixel => [
  median(pixels.map(([red]) => red)),
  median(pixels.map(([, green]) => green)),
  median(pixels.map(([, , blue]) => blue)),
  median(pixels.map(([, , , alpha]) => alpha)),
];

/** Builds a picture from one pixel at a time, within a box. Pixels without a value stay empty. */
const buildPart = (kind: Kind, box: Box, pixelAt: (index: number) => Pixel | undefined) => {
  const { width, height } = PICTURE_SIZES[kind];
  const image = new ImageData(width, height);
  for (let y = box.y; y < box.y + box.height; y++) {
    for (let x = box.x; x < box.x + box.width; x++) {
      const index = (y * width + x) * 4;
      const pixel = pixelAt(index);
      if (pixel === undefined || pixel[3] === 0) continue;
      const [red, green, blue, alpha] = pixel;
      image.data.set(
        [(red * 255) / alpha, (green * 255) / alpha, (blue * 255) / alpha, alpha],
        index,
      );
    }
  }
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext("2d")?.putImageData(image, 0, 0);
  return canvas;
};

/** How far a pixel can be from the median and still count as the same, out of 255. */
const TOLERANCE = 28;

/**
 * Finds what several edges have in common within a box: a letter or a star, which are the same in all of them. Their
 * borders differ, so those disappear.
 */
const commonPart = (pictures: ReadonlyArray<Uint8ClampedArray>, kind: Kind, box: Box) =>
  buildPart(kind, box, (index) => {
    const pixels = pictures.map((picture) => visiblePixel(picture, index));
    const middle = middleOf(pixels);
    const agreeing = pixels.filter((pixel) =>
      pixel.every((value, channel) => Math.abs(value - (middle[channel] ?? 0)) < TOLERANCE),
    );
    return agreeing.length > pictures.length * 0.6 ? middle : undefined;
  });

const SOLID = 200;

/** Stars are brighter than the dark band behind them, which is just as solid. */
const STAR_BRIGHTNESS = 120;

/** Keeps something with its smooth rim, without the glow around it. */
const solidPart = (part: OffscreenCanvas, brightness = 0) => {
  const context = part.getContext("2d");
  if (context === null) return part;
  const { width, height } = part;
  const before = context.getImageData(0, 0, width, height).data;
  const after = context.getImageData(0, 0, width, height);
  const isSolid = (x: number, y: number) => {
    const index = (y * width + x) * 4;
    const [red = 0, green = 0, blue = 0, alpha = 0] = before.subarray(index, index + 4);
    return alpha >= SOLID && Math.max(red, green, blue) >= brightness;
  };
  const beside = [-1, 0, 1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!beside.some((down) => beside.some((right) => isSolid(x + right, y + down))))
        after.data[(y * width + x) * 4 + 3] = 0;
    }
  }
  context.putImageData(after, 0, 0);
  return part;
};

/** How many pictures decide what a glow looks like, so that a single unusual one does not. */
const CLEAREST = 5;

/**
 * Finds the letter with its glow and shade. Everything a border adds makes a pixel less transparent, so what all edges
 * share is where there is the least.
 */
const glowPart = (pictures: ReadonlyArray<Uint8ClampedArray>, kind: Kind) =>
  buildPart(kind, GLOW_AREA[kind], (index) =>
    middleOf(
      pictures
        .map((picture) => visiblePixel(picture, index))
        .toSorted((one, other) => one[3] - other[3])
        .slice(0, CLEAREST),
    ),
  );

/** The light around the star of grade R. */
const STAR_LIGHT = {
  largeEdge: { x: 64, y: 260, radius: 22 },
  smallEdge: { x: 31, y: 122, radius: 10 },
};

const paintStarLight = (context: CanvasRenderingContext2D, kind: Kind) => {
  const { x, y, radius } = STAR_LIGHT[kind];
  const light = context.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, "rgb(255 150 40 / 70%)");
  light.addColorStop(1, "rgb(255 150 40 / 0%)");
  context.fillStyle = light;
  context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
};

/** Original edges whose borders leave the letters and stars free. */
const SAMPLES = [9, 14, 17, 20, 23, 29, 48, 57, 67];

export type EdgeSource = {
  readonly code: number;
  readonly pictures: ReadonlyArray<{ readonly grade: GradeLetter; readonly picture: string }>;
};

/** The edges that the letters and stars come from, without anything else that is known about them. */
export const samplesOf = (edges: ReadonlyArray<EdgeSource>): ReadonlyArray<EdgeSource> =>
  edges
    .filter(({ code }) => SAMPLES.includes(code))
    .map(({ code, pictures }) => ({ code, pictures }));

/** Collects the letters and stars for all grades. */
export const loadLetters = async (samples: ReadonlyArray<EdgeSource>) => {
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
          glow: glowPart(pixels, kind),
          letter: solidPart(commonPart(pixels, kind, LETTER[kind])),
          star:
            grade === "R"
              ? solidPart(commonPart(pixels, kind, GOLD_STAR[kind]), STAR_BRIGHTNESS)
              : commonPart(pixels, kind, EMPTY_STAR),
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
    const area = GLOW_AREA[kind];
    if (size !== "Collection") {
      const { top, bottom: band, darkness } = BANDS[kind];
      const shade = context.createLinearGradient(card.x, 0, card.x + card.width, 0);
      shade.addColorStop(0, "rgb(0 0 0 / 2%)");
      shade.addColorStop(1, "rgb(0 0 0 / 53%)");
      context.fillStyle = shade;
      // Next to the letter, the band is already part of its glow
      const above = Math.min(top, area.y - card.y);
      context.fillRect(card.x, card.y, card.width, above);
      context.fillRect(area.x + area.width, area.y, card.width, top - above);
      context.fillStyle = `rgb(0 0 0 / ${darkness})`;
      context.fillRect(card.x, bottom - band, card.width, band);
    }
    copy(context, parts.glow, area);
    const glow = context.createLinearGradient(0, bottom - card.height / 2, 0, bottom);
    glow.addColorStop(0, "rgb(0 0 0 / 0%)");
    glow.addColorStop(1, GLOW[grade]);
    context.fillStyle = glow;
    context.fillRect(card.x, bottom - card.height / 2, card.width, card.height / 2);
    context.restore();

    paintBorder(context, border, card);
    copy(context, parts.letter, LETTER[kind]);
    if (grade === "R") {
      if (size !== "Collection") {
        paintStarLight(context, kind);
        copy(context, parts.star, GOLD_STAR[kind]);
      }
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

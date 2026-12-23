/**
 * Draws prism-layer.png, the rainbow light that turns a normal card into a prism card. Run it again after a change:
 * bun src/assets/draw-prism-layer.ts
 *
 * The layer is made for the "hard-light" blend mode, where black darkens, white brightens and grey does nothing. Grey is
 * stored as transparent instead, so that the layer also looks right when it is simply drawn over a photo.
 */
import { crc32, deflateSync } from "node:zlib";

const WIDTH = 226;
const HEIGHT = 318;

/** Parallel streaks of light, which each run through the colours of the rainbow from one end to the other. */
interface Spray {
  /** The middle of the first streak. */
  readonly at: readonly [x: number, y: number];
  /** The way from one streak to the next. */
  readonly step: readonly [x: number, y: number];
  readonly count: number;
  /** The direction from the red end to the violet end, in degrees clockwise from the right. */
  readonly angle: number;
  readonly length: number;
  readonly thickness: number;
  readonly strength: number;
}

const SPRAYS: ReadonlyArray<Spray> = [
  // Across the top
  { at: [138, 20], step: [18, 7], count: 5, angle: 97, length: 62, thickness: 1.7, strength: 0.4 },
  {
    at: [172, 18],
    step: [22, -9],
    count: 2,
    angle: 143,
    length: 66,
    thickness: 2.6,
    strength: 0.38,
  },
  { at: [82, 12], step: [-9, 27], count: 2, angle: 158, length: 44, thickness: 9, strength: 0.28 },
  { at: [6, 10], step: [13, -5], count: 2, angle: 102, length: 44, thickness: 4.5, strength: 0.6 },
  { at: [44, 38], step: [-20, 15], count: 2, angle: 6, length: 96, thickness: 5, strength: 0.2 },
  // Down the sides, next to the face
  {
    at: [214, 94],
    step: [-9, 21],
    count: 3,
    angle: 146,
    length: 62,
    thickness: 3.6,
    strength: 0.7,
  },
  { at: [22, 82], step: [6, 27], count: 2, angle: 42, length: 48, thickness: 8, strength: 0.34 },
  { at: [10, 160], step: [8, 11], count: 2, angle: 6, length: 52, thickness: 2, strength: 0.5 },
  { at: [216, 168], step: [-13, 9], count: 2, angle: 94, length: 54, thickness: 6, strength: 0.26 },
  // Over the lower third, in two crossing directions
  {
    at: [14, 244],
    step: [27, -19],
    count: 3,
    angle: -31,
    length: 56,
    thickness: 3.2,
    strength: 0.9,
  },
  { at: [34, 238], step: [20, 25], count: 2, angle: 233, length: 84, thickness: 2, strength: 0.62 },
  {
    at: [82, 256],
    step: [17, 3],
    count: 3,
    angle: -33,
    length: 52,
    thickness: 2.1,
    strength: 0.95,
  },
  {
    at: [110, 294],
    step: [-33, 15],
    count: 2,
    angle: 283,
    length: 60,
    thickness: 3.8,
    strength: 0.8,
  },
  {
    at: [128, 292],
    step: [17, 8],
    count: 2,
    angle: 236,
    length: 70,
    thickness: 2.2,
    strength: 0.66,
  },
  { at: [162, 268], step: [11, -9], count: 2, angle: 231, length: 54, thickness: 4.4, strength: 1 },
  {
    at: [158, 240],
    step: [26, -8],
    count: 2,
    angle: -33,
    length: 50,
    thickness: 2.6,
    strength: 0.6,
  },
  {
    at: [208, 256],
    step: [12, -16],
    count: 2,
    angle: 236,
    length: 80,
    thickness: 3.8,
    strength: 0.9,
  },
  { at: [40, 288], step: [22, 13], count: 2, angle: 8, length: 66, thickness: 6, strength: 0.3 },
  {
    at: [128, 226],
    step: [-18, 12],
    count: 2,
    angle: 52,
    length: 50,
    thickness: 7,
    strength: 0.28,
  },
  // Hairlines
  {
    at: [66, 270],
    step: [41, -8],
    count: 4,
    angle: 52,
    length: 150,
    thickness: 0.7,
    strength: 0.22,
  },
  { at: [28, 32], step: [21, -6], count: 2, angle: 45, length: 90, thickness: 0.8, strength: 0.2 },
];

type Colour = readonly [red: number, green: number, blue: number];

/** Round spots of light, like lamps out of focus. */
interface Lamp {
  readonly at: readonly [x: number, y: number];
  readonly radius: number;
  /** How far the edge spreads out. */
  readonly blur: number;
  readonly colour: Colour;
}

const LAMPS: ReadonlyArray<Lamp> = [
  // Coloured haze along the edges
  { at: [14, 74], radius: 24, blur: 14, colour: [0.32, 0.2, 0.18] },
  { at: [30, 214], radius: 22, blur: 14, colour: [0.24, 0.14, 0.18] },
  { at: [70, 6], radius: 30, blur: 14, colour: [0.2, 0.17, 0.12] },
  { at: [226, 40], radius: 20, blur: 14, colour: [0.12, 0.16, 0.2] },
  { at: [150, 220], radius: 26, blur: 14, colour: [0.2, 0.15, 0.1] },
  { at: [96, 312], radius: 26, blur: 12, colour: [0.14, 0.2, 0.18] },
  // A row of small lamps, and brighter ones that are cut off by the edges
  { at: [0, 66], radius: 8, blur: 3, colour: [0.4, 0.26, 0.12] },
  { at: [-2, 104], radius: 8, blur: 3, colour: [0.4, 0.28, 0.14] },
  { at: [98, 206], radius: 6, blur: 2, colour: [0.3, 0.22, 0.14] },
  { at: [150, 195], radius: 3.5, blur: 1.2, colour: [0.3, 0.24, 0.16] },
  { at: [167, 191], radius: 4, blur: 1.2, colour: [0.36, 0.28, 0.18] },
  { at: [184, 190], radius: 4, blur: 1.2, colour: [0.44, 0.36, 0.22] },
  { at: [200, 186], radius: 4, blur: 1.2, colour: [0.52, 0.42, 0.28] },
  { at: [203, 306], radius: 9, blur: 2.5, colour: [0.6, 0.52, 0.42] },
];

const bell = (distance: number, width: number) => Math.exp(-((distance / width) ** 2) / 2);

/** The colour of the rainbow at a place from 0, red, to 1, violet. */
const rainbow = (place: number): Colour => [
  1.15 * bell(place - 0.19, 0.19) + 0.4 * bell(place - 0.96, 0.1),
  0.9 * bell(place - 0.46, 0.17),
  0.75 * bell(place - 0.77, 0.14),
];

/** The same "random" numbers on every run, so that the picture only changes when this file does. */
const randomFrom = (seed: number) => {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 2 ** 32;
  };
};

const random = randomFrom(20_180_820);
const vary = (amount: number) => 1 + (random() * 2 - 1) * amount;

const streaks = SPRAYS.flatMap((spray) =>
  Array.from({ length: spray.count }, (_, index) => {
    const angle = ((spray.angle + (random() * 2 - 1) * 5) * Math.PI) / 180;
    return {
      x: spray.at[0] + spray.step[0] * index * vary(0.25),
      y: spray.at[1] + spray.step[1] * index * vary(0.4),
      cos: Math.cos(angle),
      sin: Math.sin(angle),
      length: spray.length * vary(0.3),
      thickness: spray.thickness * vary(0.35),
      strength: spray.strength * vary(0.3),
    };
  }),
);

/** How much light falls on a point. */
const lightAt = (x: number, y: number): Colour => {
  const light: [number, number, number] = [0, 0, 0];
  const add = (colour: Colour, strength: number) => {
    light[0] += colour[0] * strength;
    light[1] += colour[1] * strength;
    light[2] += colour[2] * strength;
  };
  for (const streak of streaks) {
    const [dx, dy] = [x - streak.x, y - streak.y];
    const along = (dx * streak.cos + dy * streak.sin) / streak.length;
    const across = dy * streak.cos - dx * streak.sin;
    const ends = 1 / (1 + Math.exp((Math.abs(along) - 0.5) * 16));
    add(rainbow(along + 0.5), streak.strength * ends * bell(across, streak.thickness));
  }
  for (const lamp of LAMPS) {
    const distance = Math.hypot(x - lamp.at[0], y - lamp.at[1]);
    add(lamp.colour, 1 / (1 + Math.exp((distance - lamp.radius) / lamp.blur)));
  }
  return light;
};

/** How strong the effect is, from 0 around the face to 1 at the edges. */
const strengthAt = (x: number, y: number) => {
  const distance = Math.hypot((x - 112) / 98, (y - 122) / 108);
  const place = Math.min(Math.max((distance - 0.35) / 0.75, 0), 1);
  return place * place * (3 - 2 * place);
};

/** How much a point without light gets darker. */
const shadeAt = (y: number) => 0.08 + 0.09 * (y / HEIGHT);

const pixelAt = (x: number, y: number): readonly number[] => {
  const strength = strengthAt(x, y);
  const change = lightAt(x, y).map((light) =>
    Math.min(Math.max((light * 0.6 - shadeAt(y)) * strength, -0.5), 0.5),
  );
  // As transparent as possible: one of the colours is then all black or all white
  const opacity = 2 * Math.max(...change.map(Math.abs));
  return [
    ...change.map((amount) => Math.round((0.5 + (opacity === 0 ? 0 : amount / opacity)) * 255)),
    Math.round(opacity * 255),
  ];
};

const chunk = (type: string, data: Uint8Array) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const [length, checksum] = [Buffer.alloc(4), Buffer.alloc(4)];
  length.writeUInt32BE(data.length);
  checksum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, checksum]);
};

const header = Buffer.alloc(13);
header.writeUInt32BE(WIDTH, 0);
header.writeUInt32BE(HEIGHT, 4);
// 8 bits for each of red, green, blue and opacity
header.set([8, 6], 8);

// Every row starts with a 0, which says that it is not filtered
const rows = Array.from({ length: HEIGHT }, (_, y) => [
  0,
  ...Array.from({ length: WIDTH }, (__, x) => pixelAt(x + 0.5, y + 0.5)).flat(),
]).flat();

await Bun.write(
  `${import.meta.dir}/prism-layer.png`,
  Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Uint8Array.from(rows), { level: 9 })),
    chunk("IEND", new Uint8Array()),
  ]),
);

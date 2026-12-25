// Always the same random numbers, kept in a table because the drawing asks for millions of them
const RANDOM = Float32Array.from({ length: 65_536 }, (_, index) => {
  const value = Math.sin(index * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
});
const uneven = (x, y, seed) =>
  RANDOM[
    (Math.imul(x, 73_856_093) ^ Math.imul(y, 19_349_663) ^ Math.imul(seed, 83_492_791)) & 65_535
  ];
const smooth = (share) => share * share * (3 - 2 * share);
const noise = (x, y, seed) => {
  const [left, top] = [Math.floor(x), Math.floor(y)];
  const [across, down] = [smooth(x - left), smooth(y - top)];
  const above = uneven(left, top, seed) * (1 - across) + uneven(left + 1, top, seed) * across;
  const below =
    uneven(left, top + 1, seed) * (1 - across) + uneven(left + 1, top + 1, seed) * across;
  return above * (1 - down) + below * down;
};
/** Several sizes of noise on top of each other, between 0 and 1. */
const cloud = (x, y, seed) =>
  [1, 2, 4, 8].reduce(
    (sum, size) => sum + noise(x * size, y * size, seed + size) / (size * 1.875),
    0,
  );
const mix = (from, to, share) => from + (to - from) * Math.min(1, Math.max(0, share));

const load = async (address) => {
  const picture = new Image();
  picture.src = address;
  await picture.decode();
  return picture;
};

/**
 * An old print with a white margin that burns. Each fire is a spot in the print and how far it has come from there, all
 * as parts of the width. Returns a canvas that has twice the pixels.
 */
const burntPrint = (photo, width, height, fires, seed) => {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [width * 2, height * 2];
  Object.assign(canvas.style, { width: `${width}px`, height: `${height}px`, position: "absolute" });
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const margin = width * 0.09;
  context.fillStyle = "#efe6d4";
  context.fillRect(0, 0, canvas.width, canvas.height);
  const [w, h] = [canvas.width - margin * 2, canvas.height - margin * 2];
  const scale = Math.max(w / photo.width, h / photo.height);
  const [cutWidth, cutHeight] = [w / scale, h / scale];
  context.filter = "sepia(0.45) contrast(0.95)";
  context.drawImage(
    photo,
    (photo.width - cutWidth) / 2,
    (photo.height - cutHeight) / 2,
    cutWidth,
    cutHeight,
    margin,
    margin,
    w,
    h,
  );
  context.filter = "none";

  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = image;
  const unit = canvas.width;
  for (let y = 0; y < canvas.height; y += 1)
    for (let x = 0; x < canvas.width; x += 1) {
      const at = (y * canvas.width + x) * 4;
      const [u, v] = [x / unit, y / unit];
      // How far this spot is from the line where the fire is now. It is behind it if this is negative
      const left =
        Math.min(...fires.map(([fx, fy, reach]) => Math.hypot(u - fx, v - fy) - reach)) +
        (cloud(u * 5, v * 5, seed) - 0.5) * 0.3 +
        (cloud(u * 26, v * 26, seed + 20) - 0.5) * 0.06;
      const stain = 0.86 + cloud(u * 9, v * 9, seed + 40) * 0.2;
      if (left > 0) {
        const brown = Math.exp(-left / 0.055);
        const heat = Math.max(0, cloud(u * 11, v * 11, seed + 60) * 2.6 - 0.75);
        const [far, near] = [Math.exp(-left / 0.02) * heat, Math.exp(-left / 0.006) * heat];
        [
          [44, 20, 8],
          [255, 74, 12],
          [255, 214, 130],
        ].forEach((_, tone, colours) => {
          const start = data[at + tone] * stain;
          data[at + tone] = Math.min(
            255,
            mix(
              mix(mix(start, colours[0][tone], brown), colours[1][tone], far * 0.85),
              colours[2][tone],
              near,
            ),
          );
        });
      } else {
        const grain = 14 + cloud(u * 22, v * 60, seed + 80) * 40;
        const ash = Math.max(0, 1 - (left + 0.075) / 0.02);
        const crack = Math.abs(cloud(u * 13, v * 13, seed + 90) - 0.5) < 0.012 ? 1 : 0;
        data[at] = mix(grain + ash * 50, 235, crack * 0.8);
        data[at + 1] = mix(grain * 0.93 + ash * 48, 84, crack * 0.8);
        data[at + 2] = mix(grain * 0.88 + ash * 46, 18, crack * 0.8);
        data[at + 3] = Math.min(255, Math.max(0, ((left + 0.085) / 0.012) * 255));
      }
    }
  context.putImageData(image, 0, 0);
  return canvas;
};

/** Puts prints on the page. Each has its photo, place, turn, size, fires and a number that makes it different. */
export const scatter = async (prints) => {
  // All photos first, because whoever takes a picture of the page does not wait for the drawing
  const photos = await Promise.all(prints.map(([photo]) => load(`../../${photo}`)));
  for (const [index, [, x, y, turn, width, height, fires, seed]] of prints.entries()) {
    const print = burntPrint(photos[index], width, height, fires, seed);
    Object.assign(print.style, {
      left: `${x - width / 2}px`,
      top: `${y - height / 2}px`,
      transform: `rotate(${turn}deg)`,
      filter: "drop-shadow(0 6px 9px rgb(0 0 0 / 75%)) drop-shadow(0 0 16px rgb(255 70 10 / 28%))",
    });
    document.getElementById("prints").append(print);
  }
};

/** Glowing bits in the air. */
export const sparks = (count, width, height, seed) => {
  for (let index = 0; index < count; index += 1) {
    const spark = document.createElement("div");
    const size = 1.4 + uneven(index, 1, seed) ** 3 * 4.6;
    Object.assign(spark.style, {
      position: "absolute",
      left: `${uneven(index, 2, seed) * width}px`,
      top: `${uneven(index, 3, seed) ** 0.7 * height}px`,
      width: `${size * (1 + uneven(index, 4, seed))}px`,
      height: `${size}px`,
      transform: `rotate(${uneven(index, 5, seed) * 180}deg)`,
      borderRadius: "50%",
      background: "#ffc27a",
      boxShadow: "0 0 7px 2px rgb(255 90 16 / 80%)",
      opacity: 0.35 + uneven(index, 6, seed) * 0.6,
    });
    document.getElementById("prints").append(spark);
  }
};

/** A dark sheet of burnt paper, which still glows along its left and right edge. */
export const charred = (width, height, seed) => {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [width, height];
  const context = canvas.getContext("2d");
  const image = context.createImageData(width, height);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 4;
      const inside =
        Math.min(x, width - x, y + 14, height - y + 14) +
        (cloud(x / 60, y / 60, seed) - 0.5) * 46 -
        16;
      const grain = 20 + cloud(x / 90, y / 26, seed + 5) * 26;
      const heat = Math.max(0, cloud(x / 50, y / 50, seed + 9) * 2.4 - 0.7);
      const [far, near] = [
        Math.exp(-Math.abs(inside) / 9) * heat,
        Math.exp(-Math.abs(inside) / 2) * heat,
      ];
      const shade = inside < 0 ? 0.35 : 1;
      data(image, at, [
        mix(mix(grain * 1.08 * shade, 214, far * 0.8), 255, near),
        mix(mix(grain * 0.9 * shade, 52, far * 0.8), 196, near),
        mix(mix(grain * 0.86 * shade, 8, far * 0.8), 110, near),
      ]);
    }
  context.putImageData(image, 0, 0);
  return canvas;
};
const data = (image, at, colour) => {
  image.data.set([...colour, 255], at);
};

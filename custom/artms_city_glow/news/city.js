import { add, blend, LEAN } from "../lettering/letters.js";

/** Always the same random number between 0 and 1. */
export const uneven = (seed) => {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
};

/** Moves a line of points to its left side, so that lanes run next to each other around every bend. */
const beside = (points, distance) => {
  const sides = points.slice(1).map(([x, y], index) => {
    const [fromX, fromY] = points[index];
    const length = Math.hypot(x - fromX, y - fromY);
    return [(y - fromY) / length, (fromX - x) / length];
  });
  return points.map(([x, y], index) => {
    const [beforeX, beforeY] = sides[Math.max(0, index - 1)];
    const [afterX, afterY] = sides[Math.min(sides.length - 1, index)];
    const [sumX, sumY] = [beforeX + afterX, beforeY + afterY];
    const share = (2 * distance) / (sumX * sumX + sumY * sumY);
    return [x + sumX * share, y + sumY * share];
  });
};
const drawn = (points) =>
  `M${points.map((point) => point.map((value) => value.toFixed(1)).join(" ")).join("L")}`;

const WINDOWS = ["#ffb14a", "#ffd38a", "#ff6fa8", "#a47bff"];

/** The city from above at night: slanted blocks, a few lit windows, and street lights at the corners. */
export const blocks = (page, { width, height, size = 1, bright = 1 }) => {
  const [rowHeight, street] = [70 * size, 13 * size];
  const ground = add(page, "g");
  const lit = add(page, "g");
  const slanted = (x, y, wide, high) =>
    `M${(x + LEAN * high).toFixed(1)} ${y.toFixed(1)}h${wide.toFixed(1)}l${(-LEAN * high).toFixed(1)} ${high.toFixed(1)}h${(-wide).toFixed(1)}Z`;
  for (let row = 0; row * rowHeight < height + rowHeight; row += 1) {
    const top = row * rowHeight - 20 * size;
    const high = rowHeight - street;
    // Each row starts further left, so that the streets go on in one slanted line now and then
    let x = -120 * size - row * rowHeight * LEAN - uneven(row) * 60 * size;
    for (let index = 0; x < width + 40 * size; index += 1) {
      const seed = row * 41 + index * 7;
      const wide = (46 + uneven(seed) * 92) * size;
      add(ground, "path", {
        d: slanted(x, top, wide, high),
        fill: ["#1a1130", "#1f1438", "#170f2a", "#241742"][Math.floor(uneven(seed + 1) * 4)],
      });
      // Every other house has a roof in another tone
      if (uneven(seed + 2) > 0.5)
        add(ground, "path", {
          d: slanted(
            x + wide * 0.16 + LEAN * high * 0.2,
            top + high * 0.2,
            wide * 0.42,
            high * 0.6,
          ),
          fill: "#2b1c4d",
        });
      if (uneven(seed + 3) > 0.52)
        for (let line = 0; line < 5; line += 1)
          for (let place = 0; place * 8.4 * size < wide - 14 * size; place += 1) {
            const luck = uneven(seed + line * 13 + place * 3.7);
            if (luck < 0.62) continue;
            const y = top + (8 + line * 9.4) * size;
            add(lit, "path", {
              d: slanted(
                x + (7 + place * 8.4) * size + LEAN * (top + high - y - 4.6 * size),
                y,
                4.6 * size,
                4.6 * size,
              ),
              fill: WINDOWS[Math.floor(uneven(seed + place + line * 5) * WINDOWS.length)],
              opacity: (0.25 + (luck - 0.62) * 1.5) * bright,
            });
          }
      add(lit, "circle", {
        cx: x + wide + street * 0.5,
        cy: top + high + street * 0.5,
        r: 1.7 * size,
        fill: "#ffd38a",
        opacity: 0.8 * bright,
      });
      x += wide + street;
    }
  }
};

/** A motorway along some points: amber lights on one side, pink and violet ones on the other, with a glow around them. */
export const motorway = (page, id, points, size, across) => {
  const defs = page.querySelector("defs");
  const glow = add(defs, "filter", {
    id: `${id}-glow`,
    x: "-20%",
    y: "-60%",
    width: "140%",
    height: "220%",
  });
  add(glow, "feGaussianBlur", { stdDeviation: 7 * size });
  const line = (distance, attributes) =>
    add(page, "path", { d: drawn(beside(points, distance * size)), fill: "none", ...attributes });
  line(0, { stroke: "#0b0714", "stroke-width": 30 * size });
  const coming = blend(page, `${id}-coming`, across, ["#ff8a3c", "#ffb14a", "#ffd38a", "#ffb14a"]);
  const going = blend(page, `${id}-going`, across, ["#ff4f8f", "#d95bff", "#8f62ff", "#ff4f8f"]);
  const lanes = [
    [7, coming, "#fff3dc", [12, 76, 34, 122, 9, 38, 24, 190]],
    [-7, going, "#ffd9f0", [20, 92, 9, 46, 36, 164, 13, 68]],
  ];
  for (const [distance, stroke] of lanes)
    line(distance, { stroke, "stroke-width": 13 * size, opacity: 0.8, filter: `url(#${id}-glow)` });
  for (const [distance, stroke, light, cars] of lanes) {
    line(distance, { stroke, "stroke-width": 4.6 * size });
    line(distance, {
      stroke: light,
      "stroke-width": 4.6 * size,
      "stroke-dasharray": cars.map((length) => length * size).join(" "),
    });
  }
};

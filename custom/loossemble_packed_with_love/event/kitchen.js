/**
 * Everything that lies on the kitchen table of the theme "Packed with Love": lemons, flowers, lunch boxes and a tiny
 * rocket. The round things are real surfaces in three dimensions, lit from the upper left.
 */
export const add = (parent, name, attributes = {}, text) => {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (text !== undefined) element.textContent = text;
  parent.append(element);
  return element;
};

/** Always the same random number between 0 and 1 for the same seed. */
const uneven = (seed) => {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
};

const NAVY = "#1d3358";
const CREAM = "#fbf4e4";
const ORANGE = "#d27a54";
const YELLOW = "#f3c22b";
const RIND = [
  "#a87408",
  "#cd9a10",
  "#e6b81a",
  "#f4cd2c",
  "#fbdc48",
  "#ffe978",
  "#fff4b0",
  "#fffde8",
];
const GREENS = ["#0f2a18", "#17422a", "#215a35", "#317544", "#4b935a", "#80ba79", "#d3ebc3"];
const PETALS = ["#a8781c", "#d8a832", "#f3cd55", "#fbe184", "#fff1b4", "#fffbe2"];
const SATIN = ["#8a5c14", "#b98428", "#dcab46", "#f0c768", "#f9dc92", "#fff0c4", "#fffdf2"];

/** The colour at a place between 0 and 1 in a row of colours. */
const mix = (colours, value) => {
  const at = Math.min(Math.max(value, 0), 1) * (colours.length - 1);
  const from = Math.min(Math.floor(at), colours.length - 2);
  const channel = (colour, index) => parseInt(colour.slice(1 + index * 2, 3 + index * 2), 16);
  const parts = [0, 1, 2].map((index) =>
    Math.round(
      channel(colours[from], index) * (1 - at + from) +
        channel(colours[from + 1], index) * (at - from),
    )
      .toString(16)
      .padStart(2, "0"),
  );
  return `#${parts.join("")}`;
};

const unit = (vector) => {
  const length = Math.hypot(...vector) || 1;
  return vector.map((part) => part / length);
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const SUN = unit([-0.5, -0.72, 0.72]);
const HALF = unit([SUN[0], SUN[1], SUN[2] + 1]);

/**
 * Draws a curved surface. `point` gives a place in three dimensions for two numbers from 0 to 1, and `paint` a colour for
 * how much light and shine it gets there. `sort` is for surfaces that cover themselves.
 */
const surface = (parent, point, [along, across], paint, sort = false) => {
  const grid = Array.from({ length: along + 1 }, (_, i) =>
    Array.from({ length: across + 1 }, (_unused, j) => point(i / along, j / across)),
  );
  const cells = [];
  for (let i = 0; i < along; i += 1)
    for (let j = 0; j < across; j += 1) {
      const corners = [grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]];
      const [a, b, c, d] = corners;
      const normal = unit(cross(minus(c, a), minus(d, b)));
      const back = normal[2] < 0;
      const facing = back ? normal.map((part) => -part) : normal;
      cells.push({
        depth: a[2] + b[2] + c[2] + d[2],
        colour: paint({
          light: Math.max(0, dot(facing, SUN)),
          shine: Math.max(0, dot(facing, HALF)),
          back,
          u: (i + 0.5) / along,
          v: (j + 0.5) / across,
        }),
        d: `M${corners.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join("L")}Z`,
      });
    }
  if (sort) cells.sort((a, b) => a.depth - b.depth);
  // The thin lines around the cells close the gaps between them
  const group = add(parent, "g", { "stroke-width": 0.8, "stroke-linejoin": "round" });
  let run = { colour: undefined, d: "" };
  const flush = () => {
    if (run.d !== "") add(group, "path", { d: run.d, fill: run.colour, stroke: run.colour });
  };
  for (const { colour, d } of cells) {
    if (colour !== run.colour) {
      flush();
      run = { colour, d: "" };
    }
    run.d += d;
  }
  flush();
};
const steps = (value, count = 40) => Math.round(value * count) / count;

/** A curve through these points. */
const through = (points, u) => {
  const at = Math.min(Math.max(u, 0), 0.9999) * (points.length - 1);
  const from = Math.floor(at);
  const t = at - from;
  const p = [-1, 0, 1, 2].map(
    (step) => points[Math.min(Math.max(from + step, 0), points.length - 1)],
  );
  return [0, 1].map(
    (axis) =>
      0.5 *
      (2 * p[1][axis] +
        (p[2][axis] - p[0][axis]) * t +
        (2 * p[0][axis] - 5 * p[1][axis] + 4 * p[2][axis] - p[3][axis]) * t * t +
        (3 * p[1][axis] - p[0][axis] - 3 * p[2][axis] + p[3][axis]) * t ** 3),
  );
};

/** Turns flat shapes into something round and shiny, as in the border. It works on things that are drawn around 0, 0. */
const material = (defs, id, colours, { round = 3, light = [2, 2.7] } = {}) => {
  const filter = add(defs, "filter", {
    id,
    filterUnits: "userSpaceOnUse",
    x: -260,
    y: -260,
    width: 520,
    height: 520,
    "color-interpolation-filters": "sRGB",
  });
  add(filter, "feFlood", { "flood-color": "#000", result: "black" });
  add(filter, "feGaussianBlur", { in: "SourceAlpha", stdDeviation: round });
  add(filter, "feColorMatrix", {
    values: "0 0 0 1 0  0 0 0 1 0  0 0 0 1 0  0 0 0 1 0",
    result: "surface",
  });
  for (const [result, way] of [
    ["from light", -1],
    ["against light", 1],
  ]) {
    add(filter, "feOffset", {
      in: "surface",
      dx: way * light[0],
      dy: way * light[1],
      result: "moved",
    });
    const merge = add(filter, "feMerge", { result });
    for (const input of ["black", "moved"]) add(merge, "feMergeNode", { in: input });
  }
  add(filter, "feColorMatrix", {
    in: "against light",
    values: "-1 0 0 0 1  0 -1 0 0 1  0 0 -1 0 1  0 0 0 1 0",
    result: "from shade",
  });
  add(filter, "feComposite", {
    in: "from light",
    in2: "from shade",
    operator: "arithmetic",
    k2: 1,
    k3: 1,
    k4: -0.5,
  });
  add(filter, "feGaussianBlur", { stdDeviation: 0.5 });
  const transfer = add(filter, "feComponentTransfer");
  ["feFuncR", "feFuncG", "feFuncB"].forEach((name, channel) =>
    add(transfer, name, {
      type: "table",
      tableValues: colours
        .map((colour) =>
          (parseInt(colour.slice(1 + 2 * channel, 3 + 2 * channel), 16) / 255).toFixed(3),
        )
        .join(" "),
    }),
  );
  add(filter, "feComposite", { in2: "SourceAlpha", operator: "in" });
};

const stops = (parent, colours) =>
  colours.forEach((colour, index) =>
    add(parent, "stop", { offset: index / (colours.length - 1), "stop-color": colour }),
  );

export const prepare = (page) => {
  const defs = add(page, "defs");
  const { width, height } = page.viewBox.baseVal;
  for (const [id, dy, blur, opacity] of [
    ["lift", 5, 5, 0.5],
    ["low", 2, 2, 0.45],
  ]) {
    const lift = add(defs, "filter", { id, x: "-30%", y: "-30%", width: "160%", height: "170%" });
    add(lift, "feDropShadow", {
      dx: dy * 0.5,
      dy,
      stdDeviation: blur,
      "flood-color": "#14213a",
      "flood-opacity": opacity,
    });
  }
  add(
    add(defs, "filter", { id: "soft", x: "-60%", y: "-60%", width: "220%", height: "220%" }),
    "feGaussianBlur",
    {
      stdDeviation: 5,
    },
  );
  material(defs, "navy", [
    "#0a1424",
    "#2f4770",
    "#16253f",
    "#0c1728",
    "#16253e",
    "#1c3052",
    "#243d66",
    "#2c4877",
    "#345487",
    "#42659b",
    "#6f8fc0",
    "#cfdef2",
    "#ffffff",
    "#b7cae6",
    "#4d70a6",
    "#3a5c90",
    "#315081",
  ]);
  material(defs, "silver", [
    "#3d424b",
    "#7d8590",
    "#454a54",
    "#2f343d",
    "#4b515b",
    "#6d757f",
    "#929aa4",
    "#aeb5bd",
    "#c6cbd1",
    "#d3d8dc",
    "#e4e7ea",
    "#f8fafb",
    "#ffffff",
    "#f4f6f8",
    "#dfe3e7",
    "#cdd2d7",
    "#bfc5cb",
  ]);
  material(defs, "orange", [
    "#4f2212",
    "#a4603f",
    "#6d3520",
    "#57281a",
    "#7c4029",
    "#9a5437",
    "#b56846",
    "#c97b57",
    "#d98d68",
    "#e39c78",
    "#efb698",
    "#fbe0d0",
    "#ffffff",
    "#f7d2bd",
    "#e4a07d",
    "#dc9470",
    "#d68b66",
  ]);
  material(defs, "cookie", [
    "#8a5524",
    "#c18a4a",
    "#a56c33",
    "#9a622b",
    "#b57c3c",
    "#c99150",
    "#d9a562",
    "#e4b574",
    "#ecc284",
    "#f1cb90",
    "#f6d7a4",
    "#fbe6c2",
    "#fdf0d8",
    "#fae2ba",
    "#f3cf96",
    "#eec68a",
    "#eac082",
  ]);
  const sky = add(defs, "radialGradient", { id: "sky", cx: 0.36, cy: 0.3, r: 0.95 });
  stops(sky, ["#3a5a98", "#243a70", "#16244a", "#0c1430"]);
  const tomato = add(defs, "radialGradient", { id: "tomato", cx: 0.35, cy: 0.3, r: 0.75 });
  stops(tomato, ["#ffb39a", "#ee5a3e", "#c9321f", "#8e1c12"]);
  const juice = add(defs, "radialGradient", {
    id: "juice",
    gradientUnits: "userSpaceOnUse",
    cx: 0,
    cy: 0,
    r: 0.84,
  });
  stops(juice, ["#fff3ae", "#ffe56e", "#fdd84a", "#fbcf34", "#fde37a"]);
  const peel = add(defs, "linearGradient", { id: "peel", x1: 0.1, y1: 0, x2: 0.9, y2: 1 });
  stops(peel, ["#ffe25a", "#f6c81f", "#dd9f0c"]);

  const pale = add(defs, "radialGradient", { id: "pale", r: 0.62 });
  for (const [offset, opacity] of [
    [0, 0.5],
    [0.55, 0.4],
    [1, 0],
  ])
    add(pale, "stop", { offset, "stop-color": "#c9dcf2", "stop-opacity": opacity });

  const checks = add(defs, "pattern", {
    id: "checks",
    width: 56,
    height: 56,
    patternUnits: "userSpaceOnUse",
  });
  add(checks, "rect", { width: 56, height: 56, fill: "#f7f3e8" });
  for (const size of [
    { width: 28, height: 56 },
    { width: 56, height: 28 },
  ])
    add(checks, "rect", { ...size, fill: "#5f8dc6", opacity: 0.5 });
  const weave = add(defs, "pattern", {
    id: "weave",
    width: 3,
    height: 3,
    patternUnits: "userSpaceOnUse",
  });
  add(weave, "rect", { width: 1.2, height: 3, fill: "#fff", opacity: 0.55 });
  add(weave, "rect", { width: 3, height: 1.2, fill: "#1c3358", opacity: 0.4 });
  // Large soft waves, as cloth never lies flat
  const waves = add(defs, "filter", {
    id: "waves",
    filterUnits: "userSpaceOnUse",
    x: 0,
    y: 0,
    width,
    height,
    "color-interpolation-filters": "sRGB",
  });
  add(waves, "feTurbulence", {
    type: "fractalNoise",
    baseFrequency: "0.0035 0.006",
    numOctaves: 2,
    seed: 8,
  });
  add(waves, "feColorMatrix", {
    values: "0 0 0 0 0.09  0 0 0 0 0.16  0 0 0 0 0.3  2.6 0 0 0 -1.1",
  });
};

/**
 * The checked cloth, a little paler in the middle. With `edge`, the boards of the old table show above that height.
 */
export const table = (page, edge = 0) => {
  const { width, height } = page.viewBox.baseVal;
  if (edge > 0) {
    add(page, "rect", { width, height: edge + 40, fill: "#efe4ce" });
    for (let y = 0; y < edge + 30; y += 46) {
      add(page, "path", { d: `M0 ${y}H${width}`, stroke: "#a48f70", "stroke-width": 2.4 });
      add(page, "path", { d: `M0 ${y + 2.4}H${width}`, stroke: "#fffaf0", "stroke-width": 2 });
      for (let line = 0; line < 16; line += 1)
        add(page, "path", {
          d: `M${uneven(line + y) * width} ${y + 6 + uneven(line * 3 + y) * 36}q70 ${uneven(line + y * 2) * 5 - 2.5} ${90 + uneven(line * 5) * 130} 0`,
          fill: "none",
          stroke: "#c9b697",
          "stroke-width": 1.2,
          opacity: 0.6,
        });
    }
  }
  const cloth = add(page, "g", edge > 0 ? { filter: "url(#lift)" } : {});
  if (edge > 0) {
    // A trim of lace
    let scallops = `M-20 ${edge + 20}`;
    for (let x = -20; x < width + 20; x += 28) scallops += `a14 15 0 0 1 28 0`;
    add(cloth, "path", { d: `${scallops}V${edge + 40}H-20Z`, fill: "#fffdf6" });
    for (let x = -6; x < width + 20; x += 28) {
      add(cloth, "circle", { cx: x, cy: edge + 14, r: 3.2, fill: "#c3b496" });
      for (const side of [-7, 7])
        add(cloth, "circle", { cx: x + side, cy: edge + 18, r: 1.6, fill: "#c3b496" });
    }
  }
  const top = edge > 0 ? edge + 20 : 0;
  const all = { y: top, width, height: height - top };
  add(cloth, "rect", { ...all, fill: "url(#checks)" });
  add(page, "rect", { ...all, fill: "url(#weave)", opacity: 0.13 });
  add(page, "rect", { ...all, filter: "url(#waves)", opacity: 0.2 });
  add(page, "rect", { ...all, fill: "url(#pale)" });
};

const PROFILE = [
  [-1.4, 0],
  [-1.38, 0.1],
  [-1.28, 0.17],
  [-1.15, 0.27],
  [-1, 0.47],
  [-0.8, 0.7],
  [-0.5, 0.9],
  [-0.1, 1],
  [0.3, 0.97],
  [0.62, 0.82],
  [0.88, 0.6],
  [1.06, 0.38],
  [1.18, 0.25],
  [1.3, 0.18],
  [1.4, 0.1],
  [1.42, 0],
];

/** A whole lemon. `size` is half as wide as it is, and `turn` in degrees. */
export const lemon = (page, x, y, size, turn) => {
  const fruit = add(page, "g", { filter: "url(#lift)" });
  const tilt = (turn * Math.PI) / 180;
  const point = (u, v) => {
    const [along, thick] = through(PROFILE, u).map((value) => value * size);
    const angle = (v - 0.5) * Math.PI;
    const across = Math.sin(angle) * Math.max(thick, 0.02);
    return [
      x + Math.cos(tilt) * along - Math.sin(tilt) * across,
      y + Math.sin(tilt) * along + Math.cos(tilt) * across,
      Math.cos(angle) * Math.max(thick, 0.02),
    ];
  };
  const cells = [Math.round(Math.min(200, 40 + size * 1.6)), Math.round(Math.min(130, 30 + size))];
  surface(fruit, point, cells, ({ light, shine, u, v }) => {
    const spot = uneven(Math.round(u * 90) * 13 + Math.round(v * 60) * 7) - 0.5;
    return mix(RIND, steps(0.1 + light * 0.62 + shine ** 20 * 0.36 + spot * 0.05, 60));
  });
  // The pores of the rind, each with a dark and a light side
  for (let index = 0; index < size * 2.6; index += 1) {
    const v = 0.08 + uneven(index + 900) * 0.84;
    const [px, py] = point(0.3 + uneven(index) * 0.46, v);
    const pore = size * 0.011 * Math.sin(v * Math.PI) + 0.25;
    add(fruit, "circle", { cx: px, cy: py, r: pore, fill: "#b07c0a", opacity: 0.5 });
    add(fruit, "circle", {
      cx: px + pore * 0.8,
      cy: py + pore,
      r: pore * 0.8,
      fill: "#fff8c8",
      opacity: 0.35,
    });
  }
};

/** A slice of lemon with its white pith and juicy segments. */
export const slice = (page, x, y, size, turn) => {
  const one = add(add(page, "g", { filter: "url(#low)" }), "g", {
    transform: `translate(${x} ${y}) rotate(${turn}) scale(${size})`,
  });
  add(one, "circle", { r: 1, fill: "url(#peel)" });
  add(one, "circle", { r: 0.9, fill: "#fff8de" });
  const at = (angle, away) =>
    `${(Math.cos(angle) * away).toFixed(3)} ${(Math.sin(angle) * away).toFixed(3)}`;
  for (let index = 0; index < 9; index += 1) {
    const [from, to] = [index + 0.09, index + 0.91].map((step) => (step / 9) * Math.PI * 2);
    add(one, "path", {
      d:
        `M${at((from + to) / 2, 0.1)}L${at(from, 0.72)}Q${at(from, 0.83)} ${at(from + 0.1, 0.83)}` +
        `A0.83 0.83 0 0 1 ${at(to - 0.1, 0.83)}Q${at(to, 0.83)} ${at(to, 0.72)}Z`,
      fill: "url(#juice)",
      stroke: "#f3bf22",
      "stroke-width": 0.012,
    });
    for (let line = 0; line < 9; line += 1) {
      const angle = from + 0.09 + uneven(index * 13 + line + x) * (to - from - 0.18);
      const start = 0.3 + uneven(index * 7 + line * 3 + y) * 0.3;
      add(one, "path", {
        d: `M${at(angle, start)}L${at(angle, start + 0.12 + uneven(line + index * 5) * 0.14)}`,
        stroke: line % 2 ? "#fffbe0" : "#eeb41c",
        "stroke-width": 0.026,
        "stroke-linecap": "round",
        opacity: 0.75,
      });
    }
  }
};

/** A leaf of a lemon tree, folded along its middle. It starts at x, y and grows in the direction of `turn`. */
export const leaf = (page, x, y, long, wide, turn, seed) => {
  const one = add(page, "g", { filter: "url(#low)" });
  const [cos, sin] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
  const point = (u, side) => {
    const reach = wide * 0.5 * Math.sin(Math.PI * Math.min(u ** 0.82, 1)) ** 1.12;
    const a = u * long;
    const b = side * reach + Math.sin(u * 3) * long * 0.05 * (seed % 2 ? 1 : -1);
    const wave = Math.cos((u - Math.abs(side) * 0.13) * 9 * Math.PI * 2);
    const z =
      Math.abs(side) ** 0.8 * reach * 0.3 +
      Math.sin(u * 9 + seed + side * 1.5) * Math.abs(side) * wide * 0.022 -
      wave * long * 0.0016 * Math.min(1, Math.abs(side) * 4);
    return [x + a * cos - b * sin, y + a * sin + b * cos, z];
  };
  surface(
    one,
    (u, v) => point(u, v * 2 - 1),
    [80, 30],
    ({ light, shine }) => mix(GREENS, steps(0.05 + light * 0.46 + shine ** 16 * 0.16)),
  );
  const line = (points) =>
    `M${points.map((place) => `${place[0].toFixed(2)} ${place[1].toFixed(2)}`).join("L")}`;
  const veins = add(one, "g", { fill: "none", stroke: "#a5d39c", "stroke-linecap": "round" });
  for (let u = 0.1; u < 0.92; u += 0.105)
    for (const side of [-1, 1])
      add(veins, "path", {
        d: line(
          [0, 0.3, 0.6, 0.88].map((away) => point(Math.min(u + away * 0.13, 1), side * away)),
        ),
        "stroke-width": long * 0.009,
        opacity: 0.3,
      });
  add(veins, "path", {
    d: line(Array.from({ length: 24 }, (_, index) => point(index / 24, 0))),
    "stroke-width": long * 0.018,
    opacity: 0.7,
  });
};

/** One of the yellow flowers next to ViVi in the photos. */
export const flower = (page, x, y, size, turn) => {
  const one = add(page, "g", { filter: "url(#low)" });
  for (const row of [0, 1])
    for (let index = 0; index < 17; index += 1) {
      const angle =
        ((index + row * 0.5) / 17) * Math.PI * 2 +
        turn +
        (uneven(index + row * 31 + x) - 0.5) * 0.12;
      const long = size * (1 - row * 0.24) * (0.92 + uneven(index * 3 + row + y) * 0.13);
      surface(
        one,
        (u, v) => {
          const side = v * 2 - 1;
          const away = long * (0.14 + u * 0.86) * (1 - 0.12 * side * side * u);
          const reach = side * long * 0.17 * Math.sin(Math.PI * (0.16 + u * 0.68)) ** 0.8;
          const z =
            Math.sin(u * Math.PI * 0.9) * long * 0.16 -
            Math.abs(Math.cos(side * 5)) * long * 0.02 * u +
            side * side * long * 0.05;
          return [
            x + Math.cos(angle) * away - Math.sin(angle) * reach,
            y + Math.sin(angle) * away + Math.cos(angle) * reach,
            z,
          ];
        },
        [14, 8],
        ({ light, u, v }) =>
          mix(
            PETALS,
            steps(
              0.1 + light * 0.72 - (u < 0.24 ? 0.25 : 0) - (v < 0.13 || v > 0.87 ? 0.12 : 0),
              24,
            ),
          ),
      );
    }
  for (let index = 0; index < 90; index += 1) {
    const away = Math.sqrt(uneven(index + x)) * size * 0.24;
    add(one, "circle", {
      cx: x + Math.cos(index * 2.4) * away,
      cy: y + Math.sin(index * 2.4) * away,
      r: size * 0.04,
      fill: ["#c98a1e", "#8a5a12", "#f0c14a", "#6d7a2a"][index % 4],
    });
  }
};

/** A bow of yellow satin, like ViVi's. `tails` are the points that its two ends run through. */
const bow = (parent, x, y, size, wide, tails) => {
  const one = add(parent, "g", { filter: "url(#low)" });
  const strip = (at, count) =>
    surface(
      one,
      (u, v) => {
        const { middle, side } = at(u);
        return middle.map((value, axis) => value + side[axis] * (v - 0.5) * wide);
      },
      [count, 5],
      ({ light, shine, back }) =>
        mix(SATIN, steps(0.12 + light * 0.55 + shine ** 14 * 0.45 - (back ? 0.12 : 0))),
      true,
    );
  for (const [index, tail] of tails.entries())
    strip((u) => {
      const [ax, ay] = through(tail, u);
      const [bx, by] = through(tail, u * 0.98 + 0.01 + (u < 0.5 ? 0.01 : 0));
      const [cx, cy] = through(tail, u * 0.98 + (u < 0.5 ? 0 : -0.01));
      const length = Math.hypot(bx - cx, by - cy) || 1;
      const roll = Math.sin(u * 7 + index * 2 + 1) * 0.75;
      return {
        middle: [ax, ay, Math.sin(u * 9 + index) * 5],
        side: [
          (-(by - cy) / length) * Math.cos(roll),
          ((bx - cx) / length) * Math.cos(roll),
          Math.sin(roll),
        ],
      };
    }, 60);
  for (const way of [-1, 1])
    strip((u) => {
      const angle = u * Math.PI * 2;
      const reach = (1 - Math.cos(angle)) / 2;
      const open = Math.sin(angle) * size * 0.3 * Math.sin(reach * Math.PI * 0.62);
      return {
        middle: [x + way * reach * size, y - reach * size * 0.26 - open * 0.62, open],
        side: [way * 0.24 * reach, 0.88 - reach * 0.1, 0.42 - 0.2 * reach],
      };
    }, 64);
  strip(
    (u) => ({
      middle: [x, y + (u - 0.5) * wide, Math.sin(u * Math.PI) * 8 + 12],
      side: [0.72, 0.04, 0],
    }),
    12,
  );
};

/** What is printed on the lunch boxes, about 6 units large each. The border has the same pictures. */
const PRINTS = {
  star: (one) =>
    add(one, "path", {
      d: "M0 -2.7Q0.4 -0.4 2.5 0Q0.4 0.4 0 2.7Q-0.4 0.4 -2.5 0Q-0.4 -0.4 0 -2.7Z",
      fill: "#e2a42c",
    }),
  planet: (one) => {
    add(one, "circle", { r: 2.1, fill: ORANGE });
    add(one, "path", {
      d: "M-1.7 -1.1Q0 -0.3 1.9 -0.7M-2 0.3Q0 1.1 2 0.5",
      fill: "none",
      stroke: "#f0b391",
      "stroke-width": 0.5,
    });
    add(one, "path", {
      d: "M-1.6 1.3C-4.6 2.6 -4 0.9 -2 -0.2M1.8 -1C4.4 -2.4 4.4 -0.9 1.9 0.5C0.8 1.1 -0.6 1.6 -1.6 1.9",
      fill: "none",
      stroke: "#22375a",
      "stroke-width": 0.7,
      "stroke-linecap": "round",
    });
  },
  lemon: (one) => {
    add(one, "circle", { r: 2.9, fill: "#eab52c" });
    add(one, "circle", { r: 2.35, fill: "#fff7dc" });
    for (let index = 0; index < 6; index += 1) {
      const [a, b] = [index + 0.12, index + 0.88].map((step) => (step / 6) * Math.PI * 2);
      add(one, "path", {
        d: `M${Math.cos((a + b) / 2) * 0.4} ${Math.sin((a + b) / 2) * 0.4}L${Math.cos(a) * 2} ${Math.sin(a) * 2}A2 2 0 0 1 ${Math.cos(b) * 2} ${Math.sin(b) * 2}Z`,
        fill: "#f3c844",
      });
    }
  },
  rocket: (one, body = "#22375a") => {
    add(one, "path", { d: "M-1.3 1.6L-2.5 3V0.8ZM1.3 1.6L2.5 3V0.8Z", fill: ORANGE });
    add(one, "path", { d: "M0 -3.4Q2.2 -1 1.3 2H-1.3Q-2.2 -1 0 -3.4Z", fill: body });
    add(one, "circle", { cy: -0.6, r: 0.75, fill: body === CREAM ? "#4a6fa8" : CREAM });
    add(one, "path", { d: "M-0.8 2.4Q0 4.4 0.8 2.4Z", fill: "#e2a42c" });
  },
};

const box = (width, height, corner) => {
  const [w, h] = [width / 2 - corner, height / 2 - corner];
  const arc = (x, y) => `a${corner} ${corner} 0 0 1 ${x} ${y}`;
  return (
    `M${-w} ${-height / 2}h${2 * w}${arc(corner, corner)}v${2 * h}${arc(-corner, corner)}` +
    `h${-2 * w}${arc(-corner, -corner)}v${-2 * h}${arc(corner, -corner)}Z`
  );
};

/** A place mat with the sky of the lunch box and a lace edge. The texts of the game are readable on it. */
export const mat = (page, x, y, width, height) => {
  const one = add(page, "g", { filter: "url(#lift)" });
  const across = Math.round(width / 26);
  const down = Math.round(height / 26);
  const scallop = (cx, cy) => add(one, "circle", { cx, cy, r: 15, fill: "#fffdf6" });
  for (let index = 0; index <= across; index += 1)
    for (const side of [y, y + height]) scallop(x + (index / across) * width, side);
  for (let index = 1; index < down; index += 1)
    for (const side of [x, x + width]) scallop(side, y + (index / down) * height);
  add(one, "rect", { x, y, width, height, rx: 10, fill: "url(#sky)" });
  add(one, "rect", {
    x: x + 7,
    y: y + 7,
    width: width - 14,
    height: height - 14,
    rx: 6,
    fill: "none",
    stroke: "#f3e6cc",
    "stroke-width": 1.8,
    "stroke-dasharray": "8 5",
    opacity: 0.8,
  });
  for (let index = 0; index < 90; index += 1)
    add(one, "circle", {
      cx: x + 14 + uneven(index + 300) * (width - 28),
      cy: y + 14 + uneven(index + 400) * (height - 28),
      r: 0.5 + uneven(index + 500) ** 4 * 1.3,
      fill: index % 4 ? "#fff" : "#ffdf8a",
      opacity: 0.25 + uneven(index + 600) * 0.35,
    });
};

/** A closed lunch box, 236 wide and 176 high without its handle, with a lemon as a planet on its lid. */
export const lunchbox = (page, transform) => {
  const one = add(add(page, "g", { filter: "url(#lift)" }), "g", { transform });
  const part = (attributes) => add(one, "g", attributes);
  add(part({ filter: "url(#silver)" }), "path", {
    d: "M-58 -80V-100Q-58 -112 -46 -112H46Q58 -112 58 -100V-80",
    fill: "none",
    stroke: "#fff",
    "stroke-width": 6,
  });
  add(part({ filter: "url(#orange)" }), "path", {
    d: "M-44 -116Q-44 -121 -38 -121Q0 -116 38 -121Q44 -121 44 -116V-105Q44 -99 38 -99Q0 -94 -38 -99Q-44 -99 -44 -105Z",
  });
  for (let x = -26; x <= 26; x += 10.4)
    add(one, "path", {
      d: `M${x} -112V-103`,
      stroke: "#6b331e",
      "stroke-width": 2,
      "stroke-linecap": "round",
    });
  add(one, "path", { d: box(228, 168, 24), fill: CREAM });
  const printed = part();
  const prints = ["planet", "star", "lemon", "rocket", "star"];
  const places = [];
  for (let x = -84; x <= 84; x += 28) places.push([x, -70], [x, 70]);
  for (let y = -42; y <= 42; y += 28) places.push([-99.5, y], [99.5, y]);
  for (const [index, [x, y]] of places.entries())
    PRINTS[prints[(index * 3 + (y > 0 ? 1 : 0)) % 5]](
      add(printed, "g", {
        transform: `translate(${x} ${y}) rotate(${(uneven(index) - 0.5) * 26}) scale(2.6)`,
      }),
    );
  add(one, "path", { d: box(180, 118, 12), fill: "url(#sky)" });
  const picture = part();
  for (let index = 0; index < 46; index += 1)
    add(picture, "circle", {
      cx: (uneven(index + 7) - 0.5) * 168,
      cy: (uneven(index + 80) - 0.5) * 106,
      r: 0.5 + uneven(index + 160) ** 4 * 1.5,
      fill: index % 4 ? "#fff" : "#ffdf8a",
      opacity: 0.4 + uneven(index + 240) * 0.5,
    });
  // The planet is a lemon, and its ring goes around it
  const ring = {
    fill: "none",
    "stroke-linecap": "round",
    transform: "translate(-14 4) rotate(-20)",
  };
  add(picture, "path", {
    ...ring,
    d: "M-62 0A62 17 0 0 1 62 0",
    stroke: "#f3e6cc",
    "stroke-width": 5,
  });
  add(picture, "path", {
    d: "M-39 0C-36 -5 -33 -8 -30 -13C-22 -31 22 -31 30 -13C33 -8 36 -5 39 0C36 5 33 8 30 13C22 31 -22 31 -30 13C-33 8 -36 5 -39 0Z",
    fill: "url(#peel)",
    transform: "translate(-14 4) rotate(-20)",
  });
  add(picture, "path", {
    d: "M-26 -9C-18 -22 4 -24 14 -20",
    fill: "none",
    stroke: "#fff8d0",
    "stroke-width": 4,
    "stroke-linecap": "round",
    opacity: 0.85,
    transform: "translate(-14 4) rotate(-20)",
  });
  add(picture, "path", {
    ...ring,
    d: "M-62 0A62 17 0 0 0 62 0",
    stroke: ORANGE,
    "stroke-width": 5,
  });
  add(picture, "path", {
    ...ring,
    d: "M-62 0A62 17 0 0 0 62 0",
    stroke: "#f3e6cc",
    "stroke-width": 1.6,
  });
  PRINTS.rocket(add(picture, "g", { transform: "translate(62 -28) rotate(38) scale(5.4)" }), CREAM);
  add(picture, "path", {
    d: "M48 -8Q38 4 50 18T48 42",
    fill: "none",
    stroke: "#f3e6cc",
    "stroke-width": 2,
    "stroke-dasharray": "1 6",
    "stroke-linecap": "round",
  });
  for (const [d, width] of [
    [box(230, 170, 25), 9],
    [box(180, 118, 12), 6.4],
  ])
    add(part({ filter: "url(#navy)" }), "path", {
      d,
      fill: "none",
      stroke: "#fff",
      "stroke-width": width,
    });
  for (const x of [-82, 82]) {
    const clasp = part({ filter: "url(#silver)" });
    add(clasp, "rect", { x: x - 14, y: -96, width: 28, height: 11, rx: 2 });
    add(clasp, "path", { d: `M${x - 10} -87h20l-2.4 24q-0.8 6 -6 6h-3.2q-5.2 0 -6 -6Z` });
    add(one, "rect", { x: x - 4, y: -78, width: 8, height: 12, rx: 3, fill: "#5d6570" });
  }
  // A little rust at the corners
  for (const [x, y, size] of [
    [-104, 74, 5],
    [108, -66, 3.6],
    [-114, -20, 3],
  ]) {
    add(one, "ellipse", {
      cx: x,
      cy: y,
      rx: size * 1.3,
      ry: size,
      fill: "#8d4a22",
      transform: `rotate(40 ${x} ${y})`,
    });
    add(one, "ellipse", {
      cx: x,
      cy: y,
      rx: size * 0.8,
      ry: size * 0.6,
      fill: "#4a3a35",
      transform: `rotate(40 ${x} ${y})`,
    });
  }
  bow(one, -40, -108, 34, 13, [
    [
      [-40, -108],
      [-54, -90],
      [-44, -70],
      [-60, -50],
    ],
    [
      [-40, -108],
      [-24, -92],
      [-32, -74],
      [-18, -56],
    ],
  ]);
};

/** An open lunch box: rice with a planet of egg and seaweed, tomatoes, lemon, and rolls of egg. */
export const packed = (page, transform) => {
  const one = add(add(page, "g", { filter: "url(#lift)" }), "g", { transform });
  add(one, "path", { d: box(228, 168, 26), fill: CREAM });
  add(one, "path", { d: box(206, 146, 18), fill: "#d9cbb0" });
  add(one, "path", {
    d: "M-103 -52Q-103 -73 -82 -73H82Q103 -73 103 -52",
    fill: "none",
    stroke: "#8f7c5e",
    "stroke-width": 7,
    opacity: 0.5,
    filter: "url(#soft)",
  });
  const rice = add(one, "g", { filter: "url(#low)" });
  add(rice, "rect", { x: -97, y: -66, width: 112, height: 132, rx: 15, fill: "#e4ddcf" });
  for (let index = 0; index < 620; index += 1) {
    const [x, y] = [-92 + uneven(index) * 102, -61 + uneven(index + 1000) * 122];
    add(rice, "ellipse", {
      cx: x,
      cy: y,
      rx: 4,
      ry: 1.9,
      fill: ["#ffffff", "#fbf8f0", "#f3eee2"][index % 3],
      stroke: "#d6cdba",
      "stroke-width": 0.45,
      transform: `rotate(${uneven(index + 2000) * 180} ${x} ${y})`,
    });
  }
  const planet = add(one, "g", { filter: "url(#low)", transform: "translate(-41 2) rotate(-24)" });
  add(planet, "circle", { r: 27, fill: "#ffd95a", stroke: "#eab52c", "stroke-width": 2 });
  add(planet, "ellipse", { cx: -8, cy: -10, rx: 11, ry: 7, fill: "#fff0a8", opacity: 0.8 });
  add(planet, "path", {
    d: "M-25 5C-52 14 -46 -2 -27 -6M26 -5C50 -13 46 2 25 8C8 14 -10 15 -22 14",
    fill: "none",
    stroke: "#1d2a24",
    "stroke-width": 5.6,
    "stroke-linecap": "round",
  });
  for (const [x, y, size] of [
    [-78, -44, 3.6],
    [-6, -46, 2.8],
    [-76, 48, 2.8],
    [-2, 46, 3.8],
  ])
    add(one, "path", {
      d: "M0 -2.7Q0.4 -0.4 2.5 0Q0.4 0.4 0 2.7Q-0.4 0.4 -2.5 0Q-0.4 -0.4 0 -2.7Z",
      fill: "#1d2a24",
      transform: `translate(${x} ${y}) scale(${size})`,
    });
  // Salad, tomatoes, slices of lemon and rolls of egg
  let frill = "";
  for (let index = 0; index <= 60; index += 1) {
    const angle = (index / 60) * Math.PI * 2;
    const wave = index % 2 ? 1 : 0.86;
    frill += `${index ? "L" : "M"}${(60 + Math.cos(angle) * 41 * wave).toFixed(1)} ${(-32 + Math.sin(angle) * 34 * wave).toFixed(1)}`;
  }
  add(one, "path", {
    d: `${frill}Z`,
    fill: "#6fae4a",
    stroke: "#a8d67a",
    "stroke-width": 4,
    "stroke-linejoin": "round",
    filter: "url(#low)",
  });
  for (const [x, y] of [
    [44, -42],
    [74, -40],
    [59, -18],
  ]) {
    const tomato = add(one, "g", { filter: "url(#low)" });
    add(tomato, "circle", { cx: x, cy: y, r: 15, fill: "url(#tomato)" });
    add(tomato, "ellipse", { cx: x - 5, cy: y - 6, rx: 3.6, ry: 2.4, fill: "#fff", opacity: 0.85 });
    add(tomato, "path", {
      d: `M${x} ${y}l-6 -4M${x} ${y}l6 -4M${x} ${y}l-3 6M${x} ${y}l4 6`,
      stroke: "#3f7a34",
      "stroke-width": 2.6,
      "stroke-linecap": "round",
    });
  }
  slice(one, 78, 30, 21, 10);
  slice(one, 82, 48, 21, 40);
  for (const y of [22, 50]) {
    const roll = add(one, "g", { filter: "url(#low)" });
    add(roll, "rect", {
      x: 21,
      y: y - 13,
      width: 34,
      height: 26,
      rx: 11,
      fill: "#ffdf6a",
      stroke: "#e8b53a",
      "stroke-width": 1.6,
    });
    add(roll, "path", {
      d: `M44 ${y + 1}a4 3.4 0 1 0 -6 2.4a9 7.6 0 1 0 -4 -11`,
      fill: "none",
      stroke: "#d99a26",
      "stroke-width": 2,
      "stroke-linecap": "round",
    });
  }
  add(add(one, "g", { filter: "url(#navy)" }), "path", {
    d: box(230, 170, 27),
    fill: "none",
    stroke: "#fff",
    "stroke-width": 8,
  });
};

/** A star of shortbread with icing. */
export const cookie = (page, x, y, size, turn, icing = "#fffdf6") => {
  let d = "";
  for (let index = 0; index < 10; index += 1) {
    const angle = (index / 10) * Math.PI * 2 - Math.PI / 2;
    const reach = index % 2 ? 0.56 : 1;
    d += `${index ? "L" : "M"}${(Math.cos(angle) * reach * 40).toFixed(1)} ${(Math.sin(angle) * reach * 40).toFixed(1)}`;
  }
  d += "Z";
  const one = add(add(page, "g", { filter: "url(#low)" }), "g", {
    transform: `translate(${x} ${y}) rotate(${turn}) scale(${size / 50})`,
    "stroke-linejoin": "round",
  });
  add(add(one, "g", { filter: "url(#cookie)" }), "path", { d, stroke: "#fff", "stroke-width": 20 });
  add(one, "path", { d, fill: icing, stroke: icing, "stroke-width": 9, transform: "scale(0.86)" });
  add(one, "path", {
    d: "M-18 -8Q-10 -14 -6 -24",
    fill: "none",
    stroke: "#fff",
    "stroke-width": 4,
    "stroke-linecap": "round",
    opacity: 0.8,
  });
};

/** A tiny tin rocket that flies up along `trail`, a path of dots. */
export const rocket = (page, x, y, size, turn, trail) => {
  if (trail !== undefined)
    add(page, "path", {
      d: trail,
      fill: "none",
      stroke: "#fffdf6",
      "stroke-width": 5,
      "stroke-dasharray": "0.1 14",
      "stroke-linecap": "round",
      filter: "url(#low)",
    });
  const one = add(add(page, "g", { filter: "url(#lift)" }), "g", {
    transform: `translate(${x} ${y}) rotate(${turn}) scale(${size / 50})`,
  });
  add(one, "path", { d: "M-9 40Q0 74 9 40Z", fill: "#ffb52e" });
  add(one, "path", { d: "M-4.6 40Q0 58 4.6 40Z", fill: "#fff3b8" });
  add(add(one, "g", { filter: "url(#orange)" }), "path", {
    d: "M-14 12L-31 40L-10 34ZM14 12L31 40L10 34Z",
    stroke: "#fff",
    "stroke-width": 3,
    "stroke-linejoin": "round",
  });
  surface(
    one,
    (u, v) => {
      const reach = 18 * Math.sin(Math.min(1, u * 1.02 + 0.02) ** 0.72 * Math.PI * 0.8) ** 0.8;
      const angle = (v - 0.5) * Math.PI;
      return [Math.sin(angle) * reach, -50 + u * 90, Math.cos(angle) * reach];
    },
    [70, 26],
    ({ light, shine, u }) => {
      const colours =
        u < 0.24 || (u > 0.72 && u < 0.8)
          ? ["#7c4029", "#c97b57", "#e39c78", "#fbe0d0"]
          : ["#a8977a", "#e6dac2", "#fbf4e4", "#ffffff"];
      return mix(colours, steps(0.05 + light * 0.75 + shine ** 20 * 0.4));
    },
  );
  add(one, "circle", { cy: -10, r: 9.4, fill: "#9aa3ae" });
  add(one, "circle", { cy: -10, r: 7, fill: "url(#sky)" });
  add(one, "path", {
    d: "M-4 -12Q-2 -15 1 -15",
    fill: "none",
    stroke: "#fff",
    "stroke-width": 1.8,
    "stroke-linecap": "round",
    opacity: 0.8,
  });
};

/** The letters of the theme: cream, with the colours of the lunch box around them. */
export const letters = (page, text, attributes, weight = 1) => {
  const all = { "stroke-linejoin": "round", "stroke-linecap": "round", ...attributes };
  add(
    page,
    "text",
    { ...all, stroke: NAVY, "stroke-width": 34 * weight, filter: "url(#lift)" },
    text,
  );
  add(page, "text", { ...all, stroke: YELLOW, "stroke-width": 21 * weight }, text);
  add(
    page,
    "text",
    { ...all, fill: "#b4522c", stroke: "#b4522c", "stroke-width": 12 * weight },
    text,
  );
  add(
    page,
    "text",
    { ...all, fill: "#fffaf0", stroke: "#fffaf0", "stroke-width": 4.5 * weight },
    text,
  );
};

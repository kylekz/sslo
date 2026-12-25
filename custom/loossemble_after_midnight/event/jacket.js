export const add = (parent, name, attributes = {}, text) => {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (text !== undefined) element.textContent = text;
  parent.append(element);
  return element;
};

const uneven = (seed) => {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
};

const gradient = (defs, id, kind, place, colours) => {
  const one = add(defs, `${kind}Gradient`, { id, ...place });
  colours.forEach((colour, index) =>
    add(one, "stop", { offset: index / (colours.length - 1), "stop-color": colour }),
  );
};

/**
 * Makes flat shapes look like round metal, in the same way as the border does: a blurred shape is compared with a
 * shifted copy, which tells the side in the light from the side in the shade.
 */
const metal = (defs, id, round, light, { width, height }) => {
  const filter = add(defs, "filter", {
    id,
    filterUnits: "userSpaceOnUse",
    x: 0,
    y: 0,
    width,
    height,
    "color-interpolation-filters": "sRGB",
  });
  add(filter, "feFlood", { "flood-color": "#000", result: "black" });
  add(filter, "feGaussianBlur", { in: "SourceAlpha", stdDeviation: round });
  add(filter, "feColorMatrix", {
    values: "0 0 0 1 0  0 0 0 1 0  0 0 0 1 0  0 0 0 1 0",
    result: "surface",
  });
  for (const [side, result] of [
    [-light, "lit"],
    [light, "dark"],
  ]) {
    add(filter, "feOffset", { in: "surface", dx: side * 0.8, dy: side, result: "moved" });
    const merge = add(filter, "feMerge", { result });
    for (const input of ["black", "moved"]) add(merge, "feMergeNode", { in: input });
  }
  add(filter, "feColorMatrix", {
    in: "dark",
    values: "-1 0 0 0 1  0 -1 0 0 1  0 0 -1 0 1  0 0 0 1 0",
    result: "shade",
  });
  add(filter, "feComposite", {
    in: "lit",
    in2: "shade",
    operator: "arithmetic",
    k2: 1,
    k3: 1,
    k4: -0.5,
  });
  const transfer = add(filter, "feComponentTransfer");
  const steps = [
    [0.24, 0.26, 0.3],
    [0.52, 0.56, 0.61],
    [0.3, 0.33, 0.38],
    [0.62, 0.66, 0.7],
    [0.85, 0.88, 0.9],
    [0.95, 0.96, 0.97],
    [1, 1, 1],
    [0.96, 0.97, 0.98],
    [0.82, 0.85, 0.88],
  ];
  ["feFuncR", "feFuncG", "feFuncB"].forEach((name, channel) =>
    add(transfer, name, {
      type: "table",
      tableValues: steps.map((step) => step[channel]).join(" "),
    }),
  );
  add(filter, "feComposite", { in2: "SourceAlpha", operator: "in" });
  add(filter, "feDropShadow", {
    dx: round * 0.5,
    dy: round,
    stdDeviation: round * 0.9,
    "flood-color": "#000",
    "flood-opacity": 0.8,
  });
};

/** Colours and filters. Everything else needs them, so this comes first on every page. */
export const prepare = (page) => {
  const size = page.viewBox.baseVal;
  const defs = add(page, "defs");
  metal(defs, "silver", 3, 2.6, size);
  metal(defs, "teeth", 1.5, 1.4, size);
  gradient(defs, "chrome", "linear", { x1: 0, y1: 0, x2: 0, y2: 1 }, [
    "#ffffff",
    "#ffffff",
    "#f4f7f9",
    "#dfe6eb",
    "#a7b3bd",
    "#eef2f5",
    "#ffffff",
    "#ffffff",
  ]);
  gradient(defs, "moon", "radial", { cx: 0.36, cy: 0.3, r: 0.85 }, [
    "#d4263a",
    "#b81327",
    "#8f0a1a",
    "#5f0410",
  ]);
  gradient(defs, "night", "radial", { cx: 0.5, cy: 0.42, r: 0.75 }, [
    "#8f1226",
    "#4c0a16",
    "#1c050a",
    "#0a0305",
  ]);
  gradient(defs, "gloss", "linear", { x1: 0, y1: 0, x2: 0.35, y2: 1 }, [
    "#ffffffa0",
    "#ffffff28",
    "#ffffff00",
    "#00000010",
    "#00000048",
  ]);
  gradient(defs, "scale", "linear", { x1: 0, y1: 0, x2: 0.7, y2: 1 }, [
    "#f4fafd",
    "#8fa3ae",
    "#1d262c",
    "#030405",
  ]);
  const scales = add(defs, "pattern", {
    id: "scales",
    width: 4.4,
    height: 3.4,
    patternUnits: "userSpaceOnUse",
    patternTransform: "rotate(-24) scale(3)",
  });
  for (const [x, y] of [
    [0, 0],
    [-2.2, 1.7],
    [2.2, 1.7],
  ])
    add(scales, "path", {
      d: "M0.35 1.7Q0.5 0.3 2.2 0.25Q3.9 0.3 4.05 1.7Q3.4 2.9 2.2 3.1Q1 2.9 0.35 1.7Z",
      transform: `translate(${x} ${y + 0.83}) scale(0.98 0.52)`,
      fill: "url(#scale)",
    });
  const ribs = add(defs, "pattern", {
    id: "ribs",
    width: 5,
    height: 5,
    patternUnits: "userSpaceOnUse",
    patternTransform: "rotate(45)",
  });
  add(ribs, "rect", { width: 2, height: 5, fill: "#3a0209" });

  const area = {
    filterUnits: "userSpaceOnUse",
    x: 0,
    y: 0,
    width: size.width,
    height: size.height,
  };
  // The leather shines more in some places than in others
  const patchy = add(defs, "filter", { id: "patchy", ...area });
  add(patchy, "feTurbulence", {
    type: "fractalNoise",
    baseFrequency: "0.004 0.009",
    numOctaves: 4,
    seed: 14,
  });
  add(patchy, "feColorMatrix", {
    values: "0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  3.2 0 0 0 -0.95",
    result: "spots",
  });
  add(patchy, "feComposite", { in: "SourceGraphic", in2: "spots", operator: "in" });
  add(
    add(defs, "filter", { id: "soft", x: "-30%", y: "-40%", width: "160%", height: "180%" }),
    "feGaussianBlur",
    { stdDeviation: 3.4 },
  );
  add(
    add(defs, "filter", { id: "lift", x: "-30%", y: "-30%", width: "160%", height: "160%" }),
    "feDropShadow",
    { dx: 2, dy: 6, stdDeviation: 5, "flood-color": "#000", "flood-opacity": 0.85 },
  );
};

/** The black leather of the jacket. The share tells how much it shines, from 0 to 1. */
export const leather = (page, share = 1) => {
  const { width, height } = page.viewBox.baseVal;
  add(page, "rect", { width, height, fill: "#0b0e11" });
  add(page, "rect", {
    width,
    height,
    fill: "url(#scales)",
    filter: "url(#patchy)",
    opacity: 0.62 * share,
  });
};

export const stitches = (page, d, move = 0) =>
  add(page, "path", {
    d,
    fill: "none",
    stroke: "#c21a30",
    "stroke-width": 3,
    "stroke-dasharray": "10 6.5",
    "stroke-linecap": "round",
    transform: `translate(${move} 0)`,
  });

/**
 * One side of the open zip along a line from the top to the bottom: the edge of the leather, the red cloth and the
 * teeth. What the jacket shows inside lies at the right of the line with a side of 1, and at the left with -1.
 */
export const zip = (page, d, side) => {
  const moved = (by) => ({ d, fill: "none", transform: `translate(${by * side} 0)` });
  add(page, "path", {
    ...moved(12),
    stroke: "#000",
    "stroke-width": 40,
    filter: "url(#soft)",
    opacity: 0.8,
  });
  add(page, "path", { ...moved(9), stroke: "#a80f22", "stroke-width": 24 });
  add(page, "path", { ...moved(9), stroke: "url(#ribs)", "stroke-width": 24, opacity: 0.6 });
  const teeth = add(page, "g", { filter: "url(#teeth)" });
  const line = document.createElementNS("http://www.w3.org/2000/svg", "path");
  line.setAttribute("d", d);
  for (let along = 0; along < line.getTotalLength() - 1; along += 13) {
    const [here, next] = [line.getPointAtLength(along), line.getPointAtLength(along + 1)];
    const turn = (Math.atan2(next.y - here.y, next.x - here.x) * 180) / Math.PI;
    add(teeth, "path", {
      d: "M-3.6 0H3.6L4.6 17H-4.6Z",
      transform: `translate(${here.x + side * 18} ${here.y}) rotate(${turn}) scale(1 ${-side})`,
      fill: "#fff",
    });
  }
  add(page, "path", { ...moved(-7), stroke: "#06080a", "stroke-width": 15 });
  add(page, "path", {
    ...moved(-10),
    stroke: "#8fa3ae",
    "stroke-width": 2.4,
    opacity: 0.5,
    filter: "url(#soft)",
  });
  stitches(page, d, -24 * side);
};

const STAR = Array.from({ length: 10 }, (_, corner) => {
  const angle = (corner / 10) * Math.PI * 2 - Math.PI / 2;
  const reach = corner % 2 ? 0.42 : 1;
  return [Math.cos(angle) * reach, Math.sin(angle) * reach];
});
/** A stud in the shape of a star. Each point of it has a side in the light and one in the shade. */
export const stud = (page, x, y, size) => {
  const one = add(page, "g", {
    transform: `translate(${x} ${y}) scale(${size})`,
    filter: "url(#lift)",
  });
  for (const [index, corner] of STAR.entries()) {
    const tone = Math.round(
      150 +
        Math.cos(
          ((index + 0.5) / 10) * Math.PI * 2 - Math.PI / 2 + (index % 2 ? -0.9 : 0.9) + 2.2,
        ) *
          105,
    );
    add(one, "path", {
      d: `M0 0L${corner.join(" ")}L${STAR[(index + 1) % 10].join(" ")}Z`,
      fill: `rgb(${tone - 8},${tone},${Math.min(255, tone + 8)})`,
    });
  }
};

export const BAT =
  "M0 -2.2L1 -3.6L1.6 -1.9Q4.4 -2.6 5 -5Q9 -4 11 1Q8.6 -0.6 7 1.4Q5.4 0 3.8 2Q2 1 0 4.4Q-2 1 -3.8 2Q-5.4 0 -7 1.4Q-8.6 -0.6 -11 1Q-9 -4 -5 -5Q-4.4 -2.6 -1.6 -1.9L-1 -3.6Z";
/** A sewn bat. */
export const bat = (page, transform) => {
  const one = add(add(page, "g", { filter: "url(#lift)" }), "g", {
    transform,
    "stroke-linejoin": "round",
    "stroke-linecap": "round",
  });
  add(one, "path", { d: BAT, fill: "#e23a4c", stroke: "#e23a4c", "stroke-width": 2.4 });
  add(one, "path", { d: BAT, fill: "#0b0d10", stroke: "#0b0d10", "stroke-width": 0.9 });
  add(one, "path", {
    d: "M-8.6 -1.6L-5 -3.4M-5.6 -0.4L-3 -1.4M8.6 -1.6L5 -3.4M5.6 -0.4L3 -1.4",
    fill: "none",
    stroke: "#56636c",
    "stroke-width": 0.4,
  });
};

/** The red moon as a sewn patch, 66 wide. It is a clock too, and shows five minutes after midnight. */
export const moon = (page, transform) => {
  const one = add(add(page, "g", { filter: "url(#lift)" }), "g", { transform });
  add(one, "circle", { r: 33, fill: "#1f272d" });
  add(one, "circle", { r: 30, fill: "url(#moon)" });
  for (const [cx, cy, rx, ry] of [
    [-13, -13, 7, 5],
    [12, -15, 5, 3.6],
    [15, 8, 6, 7],
    [-16, 9, 5, 6],
    [-2, 17, 8, 4.6],
  ])
    add(one, "ellipse", { cx, cy, rx, ry, fill: "#5f0410", opacity: 0.45 });
  // Threads close together, each as long as the moon is wide there
  const threads = add(one, "g", {
    transform: "rotate(-32)",
    "stroke-width": 0.8,
    "stroke-linecap": "round",
  });
  for (let line = -29.4; line < 29.4; line += 1.15) {
    const end = Math.sqrt(29.6 ** 2 - line ** 2);
    let along = -end;
    while (along < end) {
      const long = Math.min(7 + uneven(line * 5 + along) * 7, end - along);
      const tone = uneven(line * 7 + along * 3);
      add(threads, "path", {
        d: `M${along} ${line}h${Math.max(0.1, long - 0.7)}`,
        stroke: tone > 0.5 ? "#ff6b78" : "#3d020a",
        opacity: 0.12 + Math.abs(tone - 0.5) * 0.45,
      });
      along += Math.max(long, 0.5);
    }
  }
  const around = (index, count, reach) => {
    const angle = (index / count) * Math.PI * 2 - Math.PI / 2;
    return `${Math.cos(angle) * reach} ${Math.sin(angle) * reach}`;
  };
  for (let index = 0; index < 110; index += 1)
    add(one, "path", {
      d: `M${around(index, 110, 29.6)}L${around(index + 1.2, 110, 32.6)}`,
      stroke: index % 2 ? "#4a5862" : "#0b0f12",
      "stroke-width": 1.3,
      "stroke-linecap": "round",
    });
  const bone = "#f6eddd";
  for (let hour = 0; hour < 12; hour += 1)
    if (hour % 3)
      add(one, "path", {
        d: `M${around(hour, 12, 23)}L${around(hour, 12, 26)}`,
        stroke: bone,
        "stroke-width": 1.5,
        "stroke-linecap": "round",
      });
  for (const [text, x, y] of [
    ["XII", 0, -18.4],
    ["III", 22.4, 3],
    ["VI", 0, 26],
    ["IX", -22.4, 3],
  ])
    add(
      one,
      "text",
      {
        x,
        y,
        fill: bone,
        "font-family": "Luminari",
        "font-size": 9.4,
        "font-weight": 700,
        "text-anchor": "middle",
      },
      text,
    );
  const hands = add(add(page, "g", { filter: "url(#teeth)" }), "g", { transform, fill: "#fff" });
  add(hands, "path", { d: "M-1.6 3L-1.1 -10L0 -14.4L1.1 -10L1.6 3Z", transform: "rotate(2.5)" });
  add(hands, "path", { d: "M-1.2 4.4L-0.8 -16L0 -21L0.8 -16L1.2 4.4Z", transform: "rotate(30)" });
  add(hands, "circle", { r: 2.4 });
};

const GHOST =
  "M0 -12.4C5 -12.4 8.2 -8.8 8.2 -4V4.6C10.4 4.4 11.6 2.8 12.5 1.2C13.4 -0.2 15.2 0.8 14.9 2.6C14.4 6 12.4 8.6 9.6 9.8C9.8 12 10.2 14 11 16.2C9 17.4 7 16.8 5.6 15C4.2 17.6 1.4 17.6 0 15.2C-1.4 17.6 -4.2 17.6 -5.6 15C-7 16.8 -9 17.4 -11 16.2C-10.2 14 -9.8 12 -9.6 9.8C-12.4 8.6 -14.4 6 -14.9 2.6C-15.2 0.8 -13.4 -0.2 -12.5 1.2C-11.6 2.8 -10.4 4.4 -8.2 4.6V-4C-8.2 -8.8 -5 -12.4 0 -12.4Z";
const HELMET = "M0 -15.4a11 11 0 1 0 0.01 0Z";
const CANDY =
  "M-6 -1.6L-13 -6Q-11.2 0 -13 6L-6 1.6ZM6 -1.6L13 -6Q11.2 0 13 6L6 1.6ZM0 -7a7 7 0 1 0 0.01 0Z";
const SWIRL = [0, 1, 2, 3]
  .map((part) => {
    const point = (reach, turn) => {
      const angle = (part * Math.PI) / 2 + turn;
      return `${(Math.cos(angle) * reach).toFixed(2)} ${(Math.sin(angle) * reach).toFixed(2)}`;
    };
    return `M0 0Q${point(4.4, -0.5)} ${point(6.6, 0.3)}A6.6 6.6 0 0 1 ${point(6.6, 1.05)}Q${point(3.6, 0.55)} 0 0Z`;
  })
  .join("");
const BEAM = "M-6 -3H6L11.4 15H-11.4Z";
const HULL = "M-15 -5.4C-15 -8.4 -8 -9.8 0 -9.8S15 -8.4 15 -5.4S8 -1.2 0 -1.2S-15 -2.4 -15 -5.4Z";
const DOME = "M-6.4 -9C-6.4 -14 -3.4 -16.6 0 -16.6S6.4 -14 6.4 -9Z";
const COFFIN = "M-5 -14H5L9 -5.4L5.4 15H-5.4L-9 -5.4Z";
const LINE = { fill: "none", stroke: "#e6ebef", "stroke-width": 0.6, "stroke-linejoin": "round" };

/** The enamel pins: the outline of each, then its colours, and where the light falls on it. They are about 30 wide. */
const PINS = {
  // They are the crew of a ship, so the ghost wears a space helmet
  ghost: {
    d: GHOST + HELMET,
    colours: [
      { d: HELMET, fill: "#7fa3b4" },
      { d: GHOST, fill: "#fbf8f1" },
      {
        d: "M-3.1 -7.4a1.25 1.9 0 1 0 0.01 0ZM3.1 -7.4a1.25 1.9 0 1 0 0.01 0ZM-2 -2.2Q0 -1.4 2 -2.2Q1.6 1.2 0 1.2T-2 -2.2Z",
        fill: "#14181c",
      },
      { d: "M-5.6 -3.4a1.4 0.9 0 1 0 0.01 0ZM5.6 -3.4a1.4 0.9 0 1 0 0.01 0Z", fill: "#f0808c" },
      { d: HELMET, fill: "#bfe3f0", opacity: 0.2 },
      { d: HELMET, ...LINE, "stroke-width": 1.4 },
      {
        d: "M-8.4 6Q0 9.4 8.4 6",
        fill: "none",
        stroke: "#b51227",
        "stroke-width": 3,
        "stroke-linecap": "round",
      },
      {
        d: "M-4.6 7.4h0.01M0 8h0.01M4.6 7.4h0.01",
        fill: "none",
        stroke: "#e6ebef",
        "stroke-width": 1.3,
        "stroke-linecap": "round",
      },
    ],
    light: "M-8.4 -6.6A8.8 8.8 0 0 1 -3.2 -12.4",
  },
  candy: {
    d: CANDY,
    colours: [
      { d: CANDY, fill: "#b51227" },
      { d: "M-7.6 0L-12 -3M-7.6 0L-12 3M7.6 0L12 -3M7.6 0L12 3", ...LINE },
      { d: SWIRL, fill: "#f3eee4" },
      { d: "M0 -6.8a6.8 6.8 0 1 0 0.01 0Z", ...LINE },
    ],
    light: "M-4.6 -2.4A5.2 5.2 0 0 1 -1.4 -5",
  },
  ship: {
    d: BEAM + HULL + DOME,
    colours: [
      { d: BEAM, fill: "#f1d98a" },
      { d: "M-2.4 -2H2.4L4.4 14.8H-4.4Z", fill: "#fff6d2", opacity: 0.85 },
      { d: BEAM, ...LINE },
      { d: DOME, fill: "#6d8794" },
      { d: DOME, ...LINE },
      { d: HULL, fill: "#14181c" },
      { d: HULL, ...LINE },
      {
        d: "M-10 -4.9a1.2 1.2 0 1 0 0.01 0ZM-3.4 -3.9a1.2 1.2 0 1 0 0.01 0ZM3.4 -3.9a1.2 1.2 0 1 0 0.01 0ZM10 -4.9a1.2 1.2 0 1 0 0.01 0Z",
        fill: "#ff3a50",
      },
      {
        d: "M0 4.6C2 3.6 6.4 4.2 6.4 8.4S2.4 13 0 12.2C-2.4 13 -6.4 12.6 -6.4 8.4S-2 3.6 0 4.6Z",
        fill: "#e05c0c",
      },
      {
        d: "M-2.6 4.4Q-4.4 8.4 -2.6 12.4M2.6 4.4Q4.4 8.4 2.6 12.4",
        fill: "none",
        stroke: "#8f3203",
        "stroke-width": 0.5,
      },
      {
        d: "M0 4.6Q0 2.6 1.6 2",
        fill: "none",
        stroke: "#1f2a1c",
        "stroke-width": 1.4,
        "stroke-linecap": "round",
      },
      {
        d: "M-3.8 6.4L-1 8.2H-3.9ZM3.8 6.4L1 8.2H3.9ZM-3.6 9.4Q0 11 3.6 9.4Q0 12.8 -3.6 9.4Z",
        fill: "#160802",
      },
    ],
    light: "M-3.8 -11.8Q-3 -14.4 -0.6 -15",
  },
  // The pull of the zip on the border is a coffin too
  coffin: {
    d: COFFIN,
    colours: [
      { d: COFFIN, fill: "#14181c" },
      { d: "M-3.6 -11.4H3.6L6.4 -5L3.6 12.4H-3.6L-6.4 -5Z", fill: "#a80f22" },
      { d: "M-3.6 -11.4H3.6L6.4 -5L3.6 12.4H-3.6L-6.4 -5Z", ...LINE },
      {
        d: "M0 -7.6V5M-3 -3.4H3",
        fill: "none",
        stroke: "#e6ebef",
        "stroke-width": 1.7,
        "stroke-linecap": "round",
      },
    ],
    light: "M-7 -5.6L-4 -12",
  },
};

let pins = 0;
export const pin = (page, kind, transform) => {
  const { d, colours, light } = PINS[kind];
  pins += 1;
  add(add(page, "g", { filter: "url(#silver)" }), "path", {
    d,
    transform,
    stroke: "#fff",
    "stroke-width": 2.4,
    "stroke-linejoin": "round",
  });
  const enamel = add(page, "g", { transform });
  for (const colour of colours) add(enamel, "path", colour);
  add(add(enamel, "clipPath", { id: `pin${pins}` }), "path", { d });
  add(enamel, "path", { d, fill: "url(#gloss)", "clip-path": `url(#pin${pins})` });
  add(enamel, "path", {
    d: light,
    fill: "none",
    stroke: "#fff",
    "stroke-width": 1.2,
    "stroke-linecap": "round",
    opacity: 0.95,
  });
};

/** The capital M of Luminari looks like two letters, so a large small one takes its place. */
export const write = (page, text, attributes) => {
  const line = add(page, "text", { "font-family": "Luminari", "font-weight": 700, ...attributes });
  for (const part of text.split(/(M)/).filter(Boolean))
    if (part === "M") add(line, "tspan", { "font-size": "1.42em", "font-weight": 400 }, "m");
    else add(line, "tspan", {}, part);
  return line;
};

/** Letters of polished metal on a red rim, for the name of the theme. */
export const title = (page, text, x, y, size, attributes = {}) => {
  const share = size / 80;
  for (const more of [
    { stroke: "#050608", "stroke-width": 21 * share, filter: "url(#soft)", opacity: 0.9 },
    { stroke: "#c4142b", "stroke-width": 14 * share },
    { stroke: "#0a0b0e", "stroke-width": 8 * share },
    { fill: "url(#chrome)", stroke: "url(#chrome)", "stroke-width": 1.8 * share },
  ])
    write(page, text, {
      x,
      y,
      "font-size": size,
      "stroke-linejoin": "round",
      ...attributes,
      ...more,
    });
};

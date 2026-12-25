const NAMESPACE = "http://www.w3.org/2000/svg";

/** An SVG element. */
export const add = (parent, name, attributes = {}) => {
  const element = document.createElementNS(NAMESPACE, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  parent.append(element);
  return element;
};

/** Colours evenly spread, from the upper left to the lower right unless `place` says otherwise. */
const gradient = (defs, id, kind, place, colours) => {
  const element = add(defs, `${kind}Gradient`, { id, ...place });
  for (const [index, colour] of colours.entries())
    add(element, "stop", { offset: index / (colours.length - 1), "stop-color": colour });
};

/** The drawing of a page, with the materials that all pages use. */
export const sheet = (width, height) => {
  const page = add(document.body, "svg", { width, height, viewBox: `0 0 ${width} ${height}` });
  const defs = add(page, "defs");
  gradient(defs, "letters", "linear", { x1: 0, y1: 0, x2: 0, y2: 1 }, [
    "#ffffff",
    "#ffffff",
    "#e6edf4",
    "#c3d1e0",
  ]);
  gradient(defs, "box", "linear", { x1: 0, y1: 0, x2: 1, y2: 1 }, [
    "#cc4030",
    "#b02c1e",
    "#7c170e",
  ]);
  gradient(defs, "lid", "linear", { x1: 0, y1: 0, x2: 1, y2: 0.4 }, [
    "#d94c3a",
    "#bc3323",
    "#8a1c12",
  ]);
  gradient(defs, "ribbon", "linear", { x1: 0, y1: 0.4, x2: 1, y2: 0.6 }, [
    "#0e1522",
    "#8b98a8",
    "#f4f8fb",
    "#ffffff",
    "#66727f",
    "#1b2433",
    "#c3ccd5",
    "#eef2f5",
    "#2a3442",
  ]);
  for (const size of [2, 6, 14]) {
    const blur = add(defs, "filter", {
      id: `blur-${size}`,
      x: "-60%",
      y: "-60%",
      width: "220%",
      height: "220%",
    });
    add(blur, "feGaussianBlur", { stdDeviation: size });
  }
  return page;
};

/**
 * Polished silver wire. A round wire shows the studio as thin bands: its dark edges, the light, and the horizon. Each
 * band is the same line again, thinner and a little moved.
 */
export const wire = (parent, d, width) => {
  const one = add(parent, "g", {
    fill: "none",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    style: `filter: drop-shadow(${width * 0.2}px ${width * 0.45}px ${width * 0.4}px rgb(1 4 11 / 60%))`,
  });
  for (const [stroke, wide, x, y] of [
    ["#0e1522", 1, 0, 0],
    ["#8592a1", 0.8, -0.02, -0.03],
    ["#e6ebf0", 0.56, -0.08, -0.1],
    ["#ffffff", 0.3, -0.12, -0.15],
    ["#2a3545", 0.13, 0.12, 0.15],
    ["#ccd5de", 0.1, 0.27, 0.3],
  ])
    add(one, "path", {
      d,
      stroke,
      "stroke-width": width * wide,
      transform: `translate(${x * width} ${y * width})`,
    });
};

/** The bow of the card border. Its middle is at x and y, and it is about 86 times `size` wide. */
export const bow = (parent, x, y, size) => {
  const one = add(parent, "g", { transform: `translate(${x} ${y}) scale(${size})` });
  // The two ends: one thin and curled, one flat like a ribbon
  wire(one, "M-2 7C-6 20 -17 27 -28 23C-38 19 -45 27 -39 35", 2.5);
  add(one, "path", {
    d: "M-0.8 6C4 14 7 24 3 39L9.8 42C14.4 27 10.6 14 4.4 5Z",
    fill: "url(#ribbon)",
    style: "filter: drop-shadow(0.6px 1.3px 1px rgb(1 4 11 / 70%))",
  });
  wire(one, "M-1 5C-12 -9 -38 -13 -41 1C-43 13 -20 15 -1 6", 3.1);
  wire(one, "M1 5C13 -10 37 -14 41 0C44 13 21 16 1 6", 3.1);
  for (let turn = 0; turn < 5; turn += 1) {
    const left = -6.6 + turn * 3.3;
    wire(one, `M${left - 0.5} -4.4Q${left + 1.6} 0 ${left + 0.4} 5`, 3.2);
  }
  wire(one, "M-4 6.6Q0 3 4.4 6", 3.4);
};

/** A fine line with an end mark at both sides, as in a technical drawing. It measures the empty room between two things. */
export const measure = (parent, from, to, y, width) =>
  add(parent, "path", {
    d: `M${from} ${y}H${to}M${from} ${y - width * 3.4}V${y + width * 3.4}M${to} ${y - width * 3.4}V${y + width * 3.4}`,
    fill: "none",
    stroke: "#fff",
    "stroke-width": width,
  });

/**
 * The name of the theme in Futura. The letter in the middle has a lot of room for itself, as if the others had made way.
 * `right` is where the letters end. Returns where that room begins and ends.
 */
export const name = (parent, { right, y, size, gap, room, fill = "url(#letters)", ...more }) => {
  const letters = [..."SPACE"].map((letter) => {
    const text = add(parent, "text", {
      y,
      fill,
      "font-family": "Futura",
      "font-weight": 500,
      "font-size": size,
      ...more,
    });
    text.textContent = letter;
    return text;
  });
  const widths = letters.map((letter) => letter.getComputedTextLength());
  let end = right;
  const starts = [gap, room, room, gap, 0]
    .map((after, index) => ({ after, index }))
    .toReversed()
    .map(({ after, index }) => {
      const start = end - after - widths[index];
      letters[index].setAttribute("x", start);
      end = start;
      return start;
    })
    .toReversed();
  return [starts[1] + widths[1], starts[3]];
};

/** The wall of the studio in the photos: deep blue that gets lighter downwards, with a dark floor if it has a horizon. */
export const studio = (page, width, height, horizon = height) => {
  const defs = page.querySelector("defs");
  const down = { x1: 0, y1: 0, x2: 0, y2: 1 };
  gradient(defs, "wall", "linear", down, [
    "#123557",
    "#1a467a",
    "#235994",
    "#3a77ae",
    "#6fa3cd",
    "#a3c4e6",
  ]);
  add(page, "rect", { width, height: horizon, fill: "url(#wall)" });
  if (horizon < height) {
    // It starts with the colour of the wall, so that the edge between them is soft
    gradient(defs, "floor", "linear", down, [
      "#a3c4e6",
      "#4d86b6",
      "#1f5181",
      "#17446f",
      "#143d66",
      "#11365c",
      "#0f3053",
      "#0d2a49",
      "#0c2541",
    ]);
    add(page, "rect", { y: horizon, width, height: height - horizon, fill: "url(#floor)" });
  }
  gradient(defs, "corners", "radial", { cx: 0.5, cy: 0.85, r: 0.98 }, [
    "#04102000",
    "#04102000",
    "#0410208c",
  ]);
  add(page, "rect", { width, height, fill: "url(#corners)" });
};

/** A red present that is tied up with the silver wire. It stands on y, and its middle is at x. */
export const present = (parent, x, y, size) => {
  add(parent, "ellipse", {
    cx: x + size * 0.06,
    cy: y,
    rx: size * 0.66,
    ry: size * 0.08,
    fill: "#020a16",
    opacity: 0.75,
    filter: "url(#blur-6)",
  });
  const one = add(parent, "g", { transform: `translate(${x} ${y}) scale(${size / 100})` });
  add(one, "rect", { x: -47, y: -74, width: 94, height: 74, rx: 1.5, fill: "url(#box)" });
  add(one, "rect", {
    x: -47,
    y: -74,
    width: 94,
    height: 12,
    fill: "#3d0905",
    opacity: 0.5,
    filter: "url(#blur-2)",
  });
  add(one, "path", { d: "M-46 -92H46L51 -88H-51Z", fill: "#e4695a" });
  add(one, "rect", { x: -51, y: -88, width: 102, height: 19, rx: 1.5, fill: "url(#lid)" });
  add(one, "path", { d: "M-50 -87.4H50", stroke: "#f0988b", "stroke-width": 0.8, opacity: 0.8 });
  wire(one, "M0 -91V-1", 2.8);
  bow(one, 0, -95, 1);
};

/** A circle of white tape on the floor, which nobody steps into, and the light that falls into it. */
export const tape = (parent, x, y, reach, width) => {
  const [high, thin] = [reach * 0.24, width * 0.42];
  const oval = (across, down) =>
    `M${x - across} ${y}A${across} ${down} 0 1 0 ${x + across} ${y}A${across} ${down} 0 1 0 ${x - across} ${y}Z`;
  add(parent, "path", {
    d: oval(reach, high),
    fill: "#a9cbea",
    opacity: 0.2,
    filter: "url(#blur-14)",
  });
  add(parent, "path", {
    d: oval(reach, high) + oval(reach - width, high - thin),
    fill: "#f3f7fb",
    "fill-rule": "evenodd",
    opacity: 0.94,
  });
};

/** One red chair with legs of silver wire. It stands on y, and its middle is at x. */
export const chair = (parent, x, y, size) => {
  const one = add(parent, "g", { transform: `translate(${x} ${y}) scale(${size / 100})` });
  add(one, "ellipse", {
    cx: 3,
    cy: -3,
    rx: 34,
    ry: 6.5,
    fill: "#020a16",
    opacity: 0.7,
    filter: "url(#blur-2)",
  });
  // The legs at the back, the posts of the backrest, and the legs at the front
  for (const side of [-1, 1]) {
    wire(one, `M${side * 16} -46L${side * 20} -9`, 2);
    wire(one, `M${side * 14} -50V-74`, 2.2);
  }
  add(one, "path", {
    d: "M-19 -101Q0 -105 19 -101Q22.6 -100.4 22.4 -96.4L21 -75Q20.8 -71.6 17.4 -71.2Q0 -68.6 -17.4 -71.2Q-20.8 -71.6 -21 -75L-22.4 -96.4Q-22.6 -100.4 -19 -101Z",
    fill: "url(#box)",
    style: "filter: drop-shadow(0.4px 1.4px 1.2px rgb(1 4 11 / 55%))",
  });
  add(one, "path", {
    d: "M-18.6 -100.2Q0 -104 18.6 -100.2",
    fill: "none",
    stroke: "#f0988b",
    "stroke-width": 0.9,
    opacity: 0.8,
  });
  for (const side of [-1, 1]) wire(one, `M${side * 21} -42L${side * 26} -1`, 2.4);
  add(one, "path", {
    d: "M-21 -55H21Q23.4 -55 24.2 -52.6L27 -45.4Q27.6 -43 25 -43H-25Q-27.6 -43 -27 -45.4L-24.2 -52.6Q-23.4 -55 -21 -55Z",
    fill: "url(#lid)",
  });
  add(one, "path", {
    d: "M-27 -45.4Q-27.4 -43 -25 -43H25Q27.4 -43 27 -45.4V-42Q27 -39 24 -39H-24Q-27 -39 -27 -42Z",
    fill: "#8a1c12",
  });
  add(one, "path", { d: "M-26.4 -44H26.4", stroke: "#f0988b", "stroke-width": 0.8, opacity: 0.75 });
};

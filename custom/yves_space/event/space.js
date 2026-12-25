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
  gradient(defs, "silver-ball", "radial", { cx: 0.36, cy: 0.3, r: 0.76 }, [
    "#ffffff",
    "#f1f4f7",
    "#b4bdc7",
    "#4d5763",
    "#1c2531",
    "#8d98a5",
    "#dfe5eb",
  ]);
  gradient(defs, "red-ball", "radial", { cx: 0.36, cy: 0.3, r: 0.76 }, [
    "#ff9c88",
    "#dd4634",
    "#bd2f20",
    "#8f1c11",
    "#5c0e08",
    "#8f2015",
  ]);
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
export const wire = (parent, d, width, shadow = 0.6) => {
  const one = add(parent, "g", {
    fill: "none",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    style: `filter: drop-shadow(${width * 0.2}px ${width * 0.45}px ${width * 0.4}px rgb(1 4 11 / ${shadow * 100}%))`,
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

/** A small ball, of silver like the one at the ear of Yves, or red like the top. */
export const ball = (parent, x, y, r, colour = "silver") =>
  add(parent, "circle", {
    cx: x,
    cy: y,
    r,
    fill: `url(#${colour}-ball)`,
    style: `filter: drop-shadow(${r * 0.14}px ${r * 0.32}px ${r * 0.3}px rgb(1 4 11 / 60%))`,
  });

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

/** A point on an ellipse that is turned. `share` goes from 0 to 1, starts at the right and runs clockwise. */
const around = ({ x, y, rx, ry, turn }, share) => {
  const [angle, lean] = [share * Math.PI * 2, (turn * Math.PI) / 180];
  const [across, down] = [Math.cos(angle) * rx, Math.sin(angle) * ry];
  return [
    x + across * Math.cos(lean) - down * Math.sin(lean),
    y + across * Math.sin(lean) + down * Math.cos(lean),
  ];
};

/** A part of an orbit as thin wire. */
export const orbit = (parent, ellipse, from, to, width) => {
  const points = Array.from({ length: 161 }, (_, index) =>
    around(ellipse, from + ((to - from) * index) / 160)
      .map((value) => value.toFixed(2))
      .join(" "),
  );
  wire(parent, `M${points.join("L")}`, width, 0.4);
};

/** The seven stops, one for each day. The last one is red. */
export const stops = (parent, ellipse, shares, r) => {
  for (const [index, share] of shares.entries()) {
    const isLast = index === shares.length - 1;
    ball(parent, ...around(ellipse, share), isLast ? r * 1.5 : r, isLast ? "red" : "silver");
  }
};

/**
 * The name of the theme in Futura, with a lot of space between the letters. The C holds a small ball, like the silver
 * ring at the ear of Yves. `right` is where the letters end. Returns how wide it is.
 */
export const name = (
  parent,
  { right, y, size, gap, fill = "url(#letters)", dot = "url(#red-ball)", ...more },
) => {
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
  const total = widths.reduce((sum, width) => sum + width, 0) + gap * (letters.length - 1);
  let x = right - total;
  for (const [index, letter] of letters.entries()) {
    letter.setAttribute("x", x);
    if (index === 3 && dot)
      add(parent, "circle", {
        cx: x + size * 0.665,
        cy: y - size * 0.372,
        r: size * 0.07,
        fill: dot,
      });
    x += widths[index] + gap;
  }
  return total;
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

/** The silver ring with a ball that Yves wears at the ear, as large as a sculpture. */
export const hoop = (parent, x, y, r) => {
  const open = 0.42;
  const end = (angle) => `${x + Math.cos(angle) * r} ${y + Math.sin(angle) * r}`;
  wire(parent, `M${end(open)}A${r} ${r} 0 1 1 ${end(-open)}`, r * 0.17);
  ball(parent, x + r * 1.0, y, r * 0.2, "red");
};

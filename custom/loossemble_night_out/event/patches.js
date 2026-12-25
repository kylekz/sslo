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

/** Cloudy cloth in some colours, for everything that has this filter. */
const cloth = (defs, id, frequency, seed, colours, width, height) => {
  const filter = add(defs, "filter", {
    id,
    filterUnits: "userSpaceOnUse",
    x: 0,
    y: 0,
    width,
    height,
    "color-interpolation-filters": "sRGB",
  });
  add(filter, "feTurbulence", {
    type: "fractalNoise",
    baseFrequency: frequency,
    numOctaves: 5,
    seed,
    result: "noise",
  });
  add(filter, "feColorMatrix", {
    in: "noise",
    values: "1.3 0 0 0 -0.15  1.3 0 0 0 -0.15  1.3 0 0 0 -0.15  0 0 0 0 1",
  });
  const transfer = add(filter, "feComponentTransfer");
  ["feFuncR", "feFuncG", "feFuncB"].forEach((name, channel) =>
    add(transfer, name, {
      type: "table",
      tableValues: colours
        .map((colour) =>
          (parseInt(colour.slice(1 + channel * 2, 3 + channel * 2), 16) / 255).toFixed(3),
        )
        .join(" "),
    }),
  );
  add(filter, "feComposite", { in2: "SourceAlpha", operator: "in" });
};

export const prepare = (page) => {
  const { width, height } = page.viewBox.baseVal;
  const defs = add(page, "defs");
  cloth(
    defs,
    "denim",
    "0.02 0.011",
    5,
    ["#2a4052", "#36506a", "#44627c", "#5a7c94", "#7396aa", "#8fb0be"],
    width,
    height,
  );
  const lift = add(defs, "filter", {
    id: "lift",
    x: "-30%",
    y: "-30%",
    width: "160%",
    height: "160%",
  });
  add(lift, "feDropShadow", {
    dx: 2,
    dy: 5,
    stdDeviation: 4,
    "flood-color": "#05080c",
    "flood-opacity": 0.7,
  });
  const twill = add(defs, "pattern", {
    id: "twill",
    width: 4,
    height: 4,
    patternUnits: "userSpaceOnUse",
    patternTransform: "rotate(38)",
  });
  add(twill, "rect", { width: 1.5, height: 4, fill: "#fff" });
  const felt = add(defs, "pattern", {
    id: "felt",
    width: 3,
    height: 3,
    patternUnits: "userSpaceOnUse",
    patternTransform: "rotate(20)",
  });
  add(felt, "rect", { width: 1, height: 3, fill: "#000" });
  const check = add(defs, "pattern", {
    id: "check",
    width: 40,
    height: 40,
    patternUnits: "userSpaceOnUse",
  });
  add(check, "rect", { width: 40, height: 40, fill: "#e2557c" });
  for (const [at, wide, fill, opacity] of [
    [0, 15, "#a32850", 0.6],
    [23, 5, "#7ea04a", 0.75],
    [32, 2, "#ffe0a0", 0.7],
  ]) {
    add(check, "rect", { x: at, width: wide, height: 40, fill, opacity });
    add(check, "rect", { y: at, width: 40, height: wide, fill, opacity });
  }
  const dye = add(defs, "radialGradient", { id: "dye" });
  ["#fff3a0", "#ffe04a", "#ffb0cc", "#f07ab4", "#9a8fdc"].forEach((colour, index) =>
    add(dye, "stop", { offset: index / 4, "stop-color": colour }),
  );
};

/** The back of a denim jacket, with double seams along these lines. */
export const jacket = (page, seams) => {
  const { width, height } = page.viewBox.baseVal;
  add(page, "rect", { width, height, fill: "#fff", filter: "url(#denim)" });
  add(page, "rect", { width, height, fill: "url(#twill)", opacity: 0.11 });
  for (const d of seams) {
    add(page, "path", { d, fill: "none", stroke: "#0e1820", "stroke-width": 17, opacity: 0.34 });
    add(page, "path", { d, fill: "none", stroke: "#a9c0c8", "stroke-width": 11, opacity: 0.13 });
    for (const shift of [-5, 5])
      add(page, "path", {
        d,
        fill: "none",
        stroke: "#f0a24a",
        "stroke-width": 2.2,
        "stroke-dasharray": "9 4.4",
        "stroke-linecap": "round",
        transform: `translate(${shift} ${shift})`,
      });
  }
};

const star = (() => {
  let d = "";
  for (let index = 0; index < 10; index += 1) {
    const angle = (index / 10) * Math.PI * 2 - Math.PI / 2;
    const reach = index % 2 ? 26 : 52;
    d += `${index ? "L" : "M"}${(Math.cos(angle) * reach).toFixed(1)} ${(Math.sin(angle) * reach).toFixed(1)}`;
  }
  return `${d}Z`;
})();
const flower = Array.from({ length: 6 }, (_, index) => {
  const angle = (index / 6) * Math.PI * 2;
  const [x, y] = [Math.cos(angle) * 27, Math.sin(angle) * 27];
  return `M${x - 19} ${y}a19 19 0 1 0 38 0a19 19 0 1 0 -38 0Z`;
}).join("");

/** Each patch: its outline, its colours of the cloth, the rim and the thread, and what else is on it. */
const PATCHES = {
  heart: {
    d: "M0 -26C-13 -56 -54 -50 -53 -12C-52 20 -22 34 0 56C22 34 52 20 53 -12C54 -50 13 -56 0 -26Z",
    fill: "#e0246a",
    rim: "#ff9cc0",
    thread: "#fff0c8",
  },
  star: { d: star, fill: "#ffd83a", rim: "#ff8a3c", thread: "#e0457a" },
  bolt: {
    d: "M10 -56L-32 8H-6L-16 56L34 -14H6L22 -56Z",
    fill: "#ff7a2c",
    rim: "#ffe07a",
    thread: "#7a1c10",
  },
  moon: {
    d: "M14 -52A52 52 0 1 0 48 26A42 42 0 0 1 14 -52Z",
    fill: "#fff0b0",
    rim: "#6a5fc0",
    thread: "#e88a3c",
  },
  flower: {
    d: `${flower}M-24 0a24 24 0 1 0 48 0a24 24 0 1 0 -48 0Z`,
    fill: "#ffffff",
    rim: "#ff9cc0",
    more: (patch) =>
      add(patch, "circle", {
        r: 15,
        fill: "#ffc02c",
        stroke: "#e07a1c",
        "stroke-width": 3,
        "stroke-dasharray": "4 2.6",
      }),
  },
  check: {
    d: "M-44 -40L42 -44L46 38L-40 44Z",
    fill: "url(#check)",
    rim: "#e9d9b8",
    thread: "#fff0c8",
  },
  dye: {
    d: "M-48 0a48 48 0 1 0 96 0a48 48 0 1 0 -96 0Z",
    fill: "url(#dye)",
    rim: "#ff7a2c",
    thread: "#fff",
  },
};

export const patch = (page, kind, transform) => {
  const { d, fill, rim, thread, more } = PATCHES[kind];
  const one = add(page, "g", { transform, filter: "url(#lift)" });
  const round = { "stroke-linejoin": "round", "stroke-linecap": "round" };
  // Short stitches around it hold it on the cloth
  add(one, "path", { d, fill: rim, stroke: rim, "stroke-width": 17, ...round });
  add(one, "path", {
    d,
    fill: "none",
    stroke: "#000",
    "stroke-width": 17,
    "stroke-dasharray": "0.8 2.6",
    opacity: 0.2,
  });
  add(one, "path", { d, fill, stroke: fill, "stroke-width": 3, ...round });
  add(one, "path", { d, fill: "url(#felt)", opacity: 0.1 });
  if (thread)
    add(one, "path", {
      d,
      fill: "none",
      stroke: thread,
      "stroke-width": 4,
      "stroke-dasharray": "10 6.5",
      transform: "scale(0.78)",
      ...round,
    });
  more?.(one);
  return one;
};

/** A safety pin, with a few loose threads next to it. */
export const pin = (page, transform) => {
  const one = add(page, "g", {
    transform,
    filter: "url(#lift)",
    fill: "none",
    "stroke-linecap": "round",
  });
  for (const [stroke, width, shift] of [
    ["#59626d", 8, 0],
    ["#c3cad2", 5.4, -0.6],
    ["#ffffff", 1.7, -1.6],
  ]) {
    add(one, "path", {
      d: "M-44 -12H30C48 -12 48 12 30 12H-42",
      stroke,
      "stroke-width": width,
      transform: `translate(0 ${shift})`,
    });
    add(one, "path", {
      d: "M-46 -13C-60 -13 -62 -4 -62 0S-60 13 -46 13Z",
      stroke,
      fill: stroke,
      "stroke-width": width,
      transform: `translate(0 ${shift})`,
    });
  }
  return one;
};

export const threads = (page, count, seed) => {
  const { width, height } = page.viewBox.baseVal;
  for (let index = 0; index < count; index += 1) {
    const [x, y] = [uneven(seed + index) * width, uneven(seed + index + 100) * height];
    const bend = () => (uneven(seed + index * 7 + x) - 0.5) * 60;
    add(page, "path", {
      d: `M${x} ${y}q${bend()} ${bend() * 0.4} ${bend() + 20} ${bend() * 0.6 + 10}`,
      fill: "none",
      stroke: ["#f3e6cc", "#ff9cc0", "#f0a24a"][index % 3],
      "stroke-width": 1.6,
      opacity: 0.6,
      "stroke-linecap": "round",
    });
  }
};

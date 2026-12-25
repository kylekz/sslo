/**
 * Letters for the theme and its star pass, in the spirit of the album's lettering: slanted and wide, strokes of one
 * thickness, one corner round and the next one cut, and thin slits where strokes meet. No font is needed.
 * Each letter has a width and the middle line of its strokes. It stands on 0, small letters are 100 high, large ones 138.
 */
const STROKE = 24;
const LETTERS = {
  A: [108, "M12 0V-94L44 -126H84Q96 -126 96 -114V0M30 -50H84"],
  C: [98, "M86 -92V-114Q86 -126 74 -126H42L12 -96V-24Q12 -12 24 -12H64L88 -36V-46"],
  G: [102, "M88 -98V-114Q88 -126 76 -126H42L12 -96V-24Q12 -12 24 -12H66L90 -36V-62H48"],
  P: [98, "M12 0V-126H74Q86 -126 86 -114V-78L62 -54H30"],
  S: [100, "M98 -126H42L12 -96V-84Q12 -72 24 -72H76Q88 -72 88 -60V-42L58 -12H2"],
  a: [92, "M8 -88H68Q80 -88 80 -76V0M62 -52H38L12 -34V-24Q12 -12 24 -12H62"],
  e: [92, "M30 -50H80V-76Q80 -88 68 -88H40L12 -60V-24Q12 -12 24 -12H86"],
  i: [24, "M12 0V-100M12 -115V-138"],
  l: [42, "M12 -138V-24Q12 -12 24 -12H42"],
  n: [96, "M12 0V-88H72Q84 -88 84 -76V0"],
  o: [96, "M40 -88H72Q84 -88 84 -76V-40L56 -12H24Q12 -12 12 -24V-60Z"],
  r: [72, "M12 0V-88H48Q60 -88 60 -76V-60"],
  s: [88, "M86 -88H34L12 -66V-62Q12 -50 24 -50H64Q76 -50 76 -38V-34L54 -12H2"],
  t: [62, "M20 -132V-24Q20 -12 32 -12H60M38 -88H62M0 -88H8"],
  v: [96, "M12 -100V-44L44 -12H52L84 -44V-100"],
  w: [132, "M12 -100V-24Q12 -12 24 -12H94L120 -38V-100M66 -88V-30"],
  y: [96, "M12 -100V-24Q12 -12 24 -12H66M84 -100V6L58 32H4"],
  1: [46, "M4 -98L34 -128V0"],
};
const GAP = 15;
const SPACE = 46;
export const LEAN = 0.44;

export const add = (parent, name, attributes = {}) => {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  parent.append(element);
  return element;
};

export const widthOf = (text) =>
  [...text].reduce(
    (sum, letter) => sum + (letter === " " ? SPACE : LETTERS[letter][0] + GAP),
    -GAP,
  );

/** Writes a line whose first letter stands on x and y. `size` is the scale, and `wide` stretches it to the side. */
export const write = (parent, text, x, y, size, { wide = 1.2, ...attributes }) => {
  const line = add(parent, "g", {
    transform: `translate(${x} ${y}) matrix(${wide * size} 0 ${-LEAN * size} ${size} 0 0)`,
    fill: "none",
    "stroke-width": STROKE,
    ...attributes,
  });
  let along = 0;
  for (const letter of text) {
    if (letter !== " ") {
      add(line, "path", { d: LETTERS[letter][1], transform: `translate(${along} 0)` });
      along += LETTERS[letter][0] + GAP;
    } else along += SPACE;
  }
  return line;
};

/** Colours evenly spread, from one point of the page to another. Returns what goes into `fill` or `stroke`. */
export const blend = (page, id, [x1, y1, x2, y2], colours) => {
  const all = add(page.querySelector("defs"), "linearGradient", {
    id,
    gradientUnits: "userSpaceOnUse",
    x1,
    y1,
    x2,
    y2,
  });
  colours.forEach((colour, index) =>
    add(all, "stop", { offset: index / (colours.length - 1), "stop-color": colour }),
  );
  return `url(#${id})`;
};

/** Amber, pink and violet, like the lights on the motorway of the border. */
export const LIGHTS = ["#ffb14a", "#ff8a4c", "#ff4f8f", "#d95bff", "#8f62ff"];

/**
 * Lines of light letters with a rim in the colours of the motorway, a soft glow, and a dark shadow for bright backgrounds.
 * Each line is [text, x, y, size]. `rim` is how thick the rim is, in pixels.
 */
export const glowing = (page, id, lines, { rim, wide, across }) => {
  const defs = page.querySelector("defs");
  const colour = blend(page, `${id}-lights`, across, LIGHTS);
  const area = page.viewBox.baseVal;
  const whole = {
    filterUnits: "userSpaceOnUse",
    x: 0,
    y: 0,
    width: area.width,
    height: area.height,
  };
  /** Makes the letters thicker and softer, and paints them over with one colour or the lights. */
  const around = (name, thick, blur, paint, opacity = 1) => {
    const mask = add(defs, "mask", {
      id: `${id}-${name}-mask`,
      maskUnits: "userSpaceOnUse",
      x: 0,
      y: 0,
      width: area.width,
      height: area.height,
    });
    const filter = add(defs, "filter", { id: `${id}-${name}`, ...whole });
    add(filter, "feMorphology", { operator: "dilate", radius: thick });
    add(filter, "feGaussianBlur", { stdDeviation: blur });
    const letters = add(mask, "g", { filter: `url(#${id}-${name})` });
    for (const [text, x, y, size] of lines)
      write(letters, text, x, y, size, { wide, stroke: "#fff" });
    add(page, "rect", {
      width: area.width,
      height: area.height,
      fill: paint,
      mask: `url(#${id}-${name}-mask)`,
      opacity,
    });
  };
  around("shadow", rim * 2.4, rim * 1.6, "#0a0414", 0.95);
  around("glow", rim * 1.4, rim * 1.5, colour, 0.9);
  around("edge", rim * 1.7, 0.4, "#160a26");
  around("rim", rim, 0.3, colour);
  for (const [text, x, y, size] of lines)
    write(page, text, x, y, size, { wide, stroke: "#fff8ee" });
};

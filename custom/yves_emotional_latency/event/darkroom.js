const PLACES = ["vocal", "rhythm", "dance"];

export const add = (parent, name, attributes = {}, text) => {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (text !== undefined) element.textContent = text;
  parent.append(element);
  return element;
};

/** Colours across something round, from its left side to its right side. */
const across = (defs, id, colours) => {
  const gradient = add(defs, "linearGradient", { id });
  colours.forEach((colour, index) =>
    add(gradient, "stop", { offset: index / (colours.length - 1), "stop-color": colour }),
  );
};

export const prepare = (page) => {
  const defs = add(page, "defs");
  across(defs, "green", [
    "#06391f",
    "#12854a",
    "#35d07a",
    "#a6ffca",
    "#35d07a",
    "#1a9a56",
    "#0b5c33",
    "#04301a",
  ]);
  across(defs, "dark", ["#050607", "#1c1f24", "#4d545e", "#23272d", "#0f1114", "#020203"]);
  across(defs, "metal", [
    "#1d2025",
    "#5b626c",
    "#c9ced5",
    "#ffffff",
    "#9aa1ab",
    "#4a5059",
    "#16181c",
  ]);
  across(defs, "celluloid", ["#3b2011", "#1f1009", "#4a2915", "#241309"]);
  const shadow = add(defs, "filter", {
    id: "shadow",
    x: "-40%",
    y: "-40%",
    width: "180%",
    height: "180%",
  });
  add(shadow, "feDropShadow", {
    dx: 3,
    dy: 8,
    stdDeviation: 7,
    "flood-color": "#000",
    "flood-opacity": 0.75,
  });
};

/** A strip of film with negatives of the three photos, along the x axis. */
export const strip = (parent, transform, frames, first = 0) => {
  const film = add(parent, "g", { transform, filter: "url(#shadow)" });
  const length = frames * 92 + 8;
  add(film, "rect", { x: 0, y: -47, width: length, height: 94, rx: 3, fill: "url(#celluloid)" });
  for (let x = 8; x < length - 8; x += 17)
    for (const y of [-42, 33])
      add(film, "rect", { x, y, width: 8.5, height: 9, rx: 2, fill: "#e8ccb4", opacity: 0.85 });
  for (let index = 0; index < frames; index += 1)
    add(film, "image", {
      href: `../${PLACES[(index + first) % 3]}/portrait.jpg`,
      x: 8 + index * 92,
      y: -28,
      width: 84,
      height: 56,
      preserveAspectRatio: "xMidYMid slice",
      style:
        "filter: grayscale(1) invert(1) sepia(1) saturate(2.6) hue-rotate(-18deg) brightness(0.78)",
    });
};

/** A roll of film, 116 wide and 176 high around its middle, with the first bit of its film sticking out. */
export const roll = (parent, transform, hasTongue = true) => {
  const one = add(parent, "g", { transform, filter: "url(#shadow)" });
  if (hasTongue) {
    add(one, "path", {
      d: "M44 -56H138Q146 -56 146 -48V-6Q146 4 136 4H128V54H44Z",
      fill: "url(#celluloid)",
      stroke: "#8a4f27",
      "stroke-width": 1.4,
    });
    for (let x = 62; x < 138; x += 17)
      add(one, "rect", { x, y: -50, width: 9, height: 9, rx: 2, fill: "#e8ccb4" });
    for (let x = 62; x < 122; x += 17)
      add(one, "rect", { x, y: 39, width: 9, height: 9, rx: 2, fill: "#e8ccb4" });
  }
  add(one, "rect", { x: -17, y: -98, width: 34, height: 26, rx: 4, fill: "url(#dark)" });
  add(one, "rect", { x: -8, y: -98, width: 16, height: 8, rx: 2, fill: "#000" });
  add(one, "path", { d: "M-50 -66V62Q-50 72 0 72T50 62V-66Z", fill: "url(#green)" });
  add(one, "path", { d: "M-50 -26V26Q0 38 50 26V-26Q0 -14 -50 -26Z", fill: "url(#dark)" });
  const words = {
    "text-anchor": "middle",
    "font-family": "Helvetica Neue",
    "font-weight": 900,
    "font-stretch": "condensed",
  };
  add(one, "text", { x: 0, y: 23, "font-size": 47, fill: "#fff", ...words }, "400");
  add(one, "text", { x: 0, y: -36, "font-size": 17, fill: "#04301a", ...words }, "SOFT ERROR");
  add(one, "text", { x: 0, y: 53, "font-size": 15, fill: "#04301a", ...words }, "36 EXP.");
  for (const y of [-78, 58]) {
    add(one, "path", {
      d: `M-56 ${y + 5}Q-56 ${y} -50 ${y}H50Q56 ${y} 56 ${y + 5}V${y + 14}Q56 ${y + 22} 0 ${y + 24}T-56 ${y + 14}Z`,
      fill: "url(#metal)",
    });
    add(one, "path", {
      d: `M-55 ${y + 13}Q-55 ${y + 20} 0 ${y + 22}T55 ${y + 13}`,
      fill: "none",
      stroke: "#000",
      "stroke-width": 2,
      opacity: 0.35,
    });
  }
};

/** Prints that hang on a line to dry, from a wooden peg each. */
export const prints = (parent, line, places) => {
  add(parent, "path", {
    d: line,
    fill: "none",
    stroke: "#e9b9a4",
    "stroke-width": 2.4,
    opacity: 0.8,
  });
  places.forEach(([x, y, turn, size], index) => {
    const one = add(parent, "g", {
      transform: `translate(${x} ${y}) rotate(${turn}) scale(${size})`,
      filter: "url(#shadow)",
    });
    add(one, "rect", { x: -62, y: 4, width: 124, height: 146, fill: "#e3cdc6" });
    add(one, "image", {
      href: `../${PLACES[index % 3]}/portrait.jpg`,
      x: -54,
      y: 12,
      width: 108,
      height: 108,
      style: "filter: grayscale(1) contrast(1.2) brightness(0.92)",
    });
    add(one, "rect", {
      x: -6,
      y: -14,
      width: 12,
      height: 34,
      rx: 2,
      fill: "#c98f5c",
      stroke: "#6d4424",
      "stroke-width": 1,
    });
    add(one, "path", { d: "M-6 0H6", stroke: "#4a4f57", "stroke-width": 3 });
  });
};

/** The red light of a darkroom lies on everything. */
export const redLight = (parent, width, height) =>
  add(parent, "rect", {
    width,
    height,
    fill: "#ff3a2a",
    style: "mix-blend-mode: multiply",
    opacity: 0.86,
  });

export const loaded = (page) =>
  Promise.all(
    [...page.querySelectorAll("image")].map((image) => {
      const picture = new Image();
      picture.src = image.getAttribute("href");
      return picture.decode();
    }),
  );

/** Always the same random number between 0 and 1. */
const uneven = (seed) => {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
};

const SHADES = ["#6f868e", "#93a8ae", "#b7c8cb", "#d5e1e2", "#ebf2f1", "#fbfdfc", "#ffffff"];

/**
 * Turns whatever `draw` paints into shaggy white fur like that of the coats in the photos. Each hair is a thin sliver. It
 * points away from the nearest edge and hangs down a little, and it is whiter where the light from the upper left hits.
 */
export const fur = (canvas, draw, { hair = 12, step = 2.6, thin = 0.9 } = {}) => {
  const { width, height } = canvas;
  const paint = (blur) => {
    const copy = new OffscreenCanvas(width, height).getContext("2d");
    copy.filter = blur > 0 ? `blur(${blur}px)` : "none";
    draw(copy);
    return copy.getImageData(0, 0, width, height).data;
  };
  const shape = paint(0);
  const hill = paint(hair * 0.55);
  const at = (data, x, y) =>
    data[
      (Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))) * 4 + 3
    ] / 255;
  const context = canvas.getContext("2d");
  draw(Object.assign(context, { fillStyle: SHADES[2], strokeStyle: SHADES[2] }));
  // From long hair in the shade at the edges to short white hair on top
  for (const [pass, long, bright] of [
    [1, 1.25, -2],
    [2, 1, 0],
    [3, 0.8, 1.4],
  ]) {
    const hairs = [];
    for (let y = 0; y < height; y += step)
      for (let x = 0; x < width; x += step) {
        const seed = x * 0.37 + y * 91.7 + pass * 13.3;
        const rootX = x + (uneven(seed) - 0.5) * step * 1.6;
        const rootY = y + (uneven(seed + 1) - 0.5) * step * 1.6;
        const [column, row] = [Math.round(rootX), Math.round(rootY)];
        if (at(shape, column, row) < 0.6) continue;
        const slopeX = (at(hill, column - 2, row) - at(hill, column + 2, row)) * hair * 0.42;
        const slopeY = (at(hill, column, row - 2) - at(hill, column, row + 2)) * hair * 0.42;
        const wave = Math.sin(rootX * 0.05 + rootY * 0.03) * 0.3;
        const turn = Math.atan2(slopeY + 0.34, slopeX + wave) + (uneven(seed + 2) - 0.5) * 1.3;
        const reach = hair * long * (0.5 + uneven(seed + 3) * 0.7);
        const light = 3.6 + bright - (slopeX * 0.8 + slopeY) * 1.9 + (uneven(seed + 4) - 0.5) * 2.4;
        hairs.push({
          rootX,
          rootY,
          turn,
          reach,
          light,
          order: uneven(seed + 5),
          bend: uneven(seed + 6) - 0.5,
        });
      }
    hairs.sort((one, other) => one.order - other.order);
    for (const { rootX, rootY, turn, reach, light, bend } of hairs) {
      const [alongX, alongY] = [Math.cos(turn), Math.sin(turn)];
      const [tipX, tipY] = [
        rootX + alongX * reach - alongY * bend * reach * 0.7,
        rootY + alongY * reach + alongX * bend * reach * 0.7,
      ];
      const [halfX, halfY] = [rootX + alongX * reach * 0.5, rootY + alongY * reach * 0.5];
      context.fillStyle = SHADES[Math.min(SHADES.length - 1, Math.max(0, Math.round(light)))];
      context.beginPath();
      context.moveTo(rootX - alongY * thin, rootY + alongX * thin);
      context.quadraticCurveTo(
        halfX - alongY * thin * 0.7,
        halfY + alongX * thin * 0.7,
        tipX,
        tipY,
      );
      context.quadraticCurveTo(
        halfX + alongY * thin * 0.7,
        halfY - alongX * thin * 0.7,
        rootX + alongY * thin,
        rootY - alongX * thin,
      );
      context.fill();
    }
  }
};

const add = (parent, name, attributes) => {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  parent.append(element);
  return element;
};

/** The light on silver: on round studs, and on the setting of the stone. */
const silver = (page) => {
  const place = page.querySelector("defs");
  for (const [name, more] of [
    ["radialGradient", { id: "dome", cx: 0.36, cy: 0.3, r: 0.75 }],
    ["linearGradient", { id: "setting", x1: 0, y1: 0, x2: 0.4, y2: 1 }],
  ]) {
    const light = add(place, name, more);
    ["#ffffff", "#dfe5e8", "#98a3aa", "#4c565d", "#8e999f"].forEach((colour, index) =>
      add(light, "stop", { offset: index / 4, "stop-color": colour }),
    );
  }
  add(
    add(place, "filter", { id: "lift", x: "-30%", y: "-30%", width: "160%", height: "170%" }),
    "feDropShadow",
    {
      dx: 2,
      dy: 5,
      stdDeviation: 3.5,
      "flood-color": "#050d11",
      "flood-opacity": 0.8,
    },
  );
};

/** A belt of white leather from the left to the right edge, with seams, eyelets and pyramids, like Choerry's top. */
export const belt = (page, top, height) => {
  const width = page.viewBox.baseVal.width;
  silver(page);
  const leather = add(page.querySelector("defs"), "linearGradient", {
    id: "leather",
    x1: 0,
    y1: 0,
    x2: 0,
    y2: 1,
  });
  ["#ffffff", "#eef3f2", "#dbe4e4", "#a9b9bc"].forEach((colour, index) =>
    add(leather, "stop", { offset: index / 3, "stop-color": colour }),
  );
  add(page, "rect", {
    x: -20,
    y: top,
    width: width + 40,
    height,
    fill: "url(#leather)",
    filter: "url(#lift)",
  });
  for (const y of [top + 9, top + height - 9])
    add(page, "path", {
      d: `M0 ${y}H${width}`,
      stroke: "#4d5d65",
      "stroke-width": 2.4,
      "stroke-dasharray": "9 5",
    });
  const studs = add(page, "g", { filter: "url(#lift)" });
  for (let index = 0; index * 47 < width; index += 1) {
    const stud = add(studs, "g", {
      transform: `translate(${index * 47 + 22} ${top + height / 2})`,
    });
    if (index % 2 === 1) add(stud, "circle", { r: 6, fill: "url(#dome)" });
    else if (index % 4 === 0) {
      add(stud, "circle", { r: 13, fill: "url(#dome)" });
      add(stud, "circle", { r: 6.4, fill: "#10161a", stroke: "#f4f7f8", "stroke-width": 1.6 });
    } else
      for (const [d, fill] of [
        ["M-11 -11H11L0 0Z", "#ffffff"],
        ["M-11 -11V11L0 0Z", "#d3dbdf"],
        ["M11 -11V11L0 0Z", "#a3aeb4"],
        ["M-11 11H11L0 0Z", "#76828a"],
      ])
        add(stud, "path", { d, fill });
  }
};

const FACETS = [
  ["#ff7a86", "#c81a38", "#7d0719", "#4a020f", "#5d0413", "#7a0719", "#a80f2a", "#ee4a60"],
  ["#d92a45", "#9d0d25", "#5d0312", "#6f0517", "#8d0a20", "#b01530", "#7d071b", "#b9142f"],
];

/** The red stone behind the title of the cards, in silver, on a chain of small balls that hangs from the top of the page. */
export const stone = (page, x, y, size) => {
  const chain = add(page, "g", { filter: "url(#lift)" });
  for (const side of [-1, 1]) {
    const line = document.createElementNS("http://www.w3.org/2000/svg", "path");
    line.setAttribute(
      "d",
      `M${x + side * 25 * size} ${y - 14 * size}Q${x + side * 38 * size} ${y - 24 * size} ${x + side * 44 * size} -10`,
    );
    for (let along = 0; along < line.getTotalLength(); along += 2.9 * size) {
      const ball = line.getPointAtLength(along);
      add(chain, "circle", { cx: ball.x, cy: ball.y, r: 1.4 * size, fill: "url(#dome)" });
    }
  }
  const gem = add(add(page, "g", { filter: "url(#lift)" }), "g", {
    transform: `translate(${x} ${y}) scale(${size})`,
  });
  const corners = (wide, high, cut) => [
    [-wide + cut, -high],
    [wide - cut, -high],
    [wide, -high + cut],
    [wide, high - cut],
    [wide - cut, high],
    [-wide + cut, high],
    [-wide, high - cut],
    [-wide, -high + cut],
  ];
  const closed = (points) => `M${points.map((point) => point.join(" ")).join("L")}Z`;
  add(gem, "path", {
    d: closed(corners(28.6, 18.8, 8.4)),
    fill: "url(#setting)",
    stroke: "#ffffff",
    "stroke-width": 0.5,
  });
  const steps = [corners(26.2, 16.4, 7.2), corners(23, 13.2, 5.8), corners(19, 9.4, 4)];
  for (const [row, colours] of FACETS.entries())
    for (const [side, fill] of colours.entries()) {
      const next = (side + 1) % 8;
      const d = closed([
        steps[row][side],
        steps[row][next],
        steps[row + 1][next],
        steps[row + 1][side],
      ]);
      add(gem, "path", { d, fill, stroke: "#ff9aa6", "stroke-width": 0.18 });
    }
  add(gem, "path", { d: closed(steps[2]), fill: "#8a0a20" });
  add(gem, "path", { d: "M-14 -9.4H-5L-12 9.4H-15L-19 5.4V4Z", fill: "#ff5a70", opacity: 0.3 });
  add(gem, "path", { d: "M8 -9.4H12L5 9.4H1Z", fill: "#ff8a98", opacity: 0.22 });
  for (const [sideX, sideY] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ])
    add(gem, "circle", { cx: sideX * 23.8, cy: sideY * 14.1, r: 2.5, fill: "url(#dome)" });
  add(gem, "path", {
    d: "M-20 -23Q-19.4 -15.6 -12 -15Q-19.4 -14.4 -20 -7Q-20.6 -14.4 -28 -15Q-20.6 -15.6 -20 -23Z",
    fill: "#fff",
  });
};

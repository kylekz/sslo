/**
 * Letters drawn by hand in the style of the title of Born Stunner. A letter is made of blades: strokes with a thin waist that
 * open into two sharp points at each end. Letters are 100 high.
 */
const add = (parent, name, attributes) => {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  parent.append(element);
  return element;
};

/** Always the same random number between 0 and 1. */
const uneven = (seed) => {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
};

/** A point on a curve with any number of control points. */
const onCurve = (points, share) => {
  if (points.length === 1) return points[0];
  return onCurve(
    points
      .slice(1)
      .map(([x, y], index) => [
        points[index][0] + (x - points[index][0]) * share,
        points[index][1] + (y - points[index][1]) * share,
      ]),
    share,
  );
};

const STEPS = 40;

/**
 * The outline of one blade along `line`, one or more curves. `start` and `end` say how far the two points there stick out:
 * the one on the left to the side and lengthwise, and then the one on the right, seen against the direction of the stroke.
 */
const blade = ({ line, width, start, end, reach = 0.34, waist = 0.16 }) => {
  const at = (share) => {
    const along = Math.min(line.length - 1e-6, share * line.length);
    return onCurve(line[Math.floor(along)], along % 1);
  };
  const direction = (share) => {
    const [fromX, fromY] = at(Math.max(0, share - 0.01));
    const [toX, toY] = at(Math.min(1, share + 0.01));
    const length = Math.hypot(toX - fromX, toY - fromY);
    return [(toX - fromX) / length, (toY - fromY) / length];
  };
  const side = (sign, [startOut, startLong], [endOut, endLong]) =>
    Array.from({ length: STEPS + 1 }, (_, index) => {
      const share = index / STEPS;
      const [x, y] = at(share);
      const [alongX, alongY] = direction(share);
      const near = Math.max(0, 1 - share / reach) ** 2.3;
      const far = Math.max(0, 1 - (1 - share) / reach) ** 2.3;
      const half = (width / 2) * (1 - waist * Math.sin(Math.PI * share));
      const out = sign * (half + startOut * near + endOut * far);
      const long = endLong * far - startLong * near;
      return [x - alongY * out + alongX * long, y + alongX * out + alongY * long];
    });
  const left = side(1, start.slice(0, 2), end.slice(0, 2));
  const right = side(-1, start.slice(2), end.slice(2)).toReversed();
  // Between its two points, each end is hollow
  const hollow = (share, inwards) => {
    const [[x, y], [alongX, alongY]] = [at(share), direction(share)];
    return [x + alongX * inwards, y + alongY * inwards];
  };
  const text = ([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`;
  const [last, ...back] = right;
  return `M${left.map(text).join("L")}Q${text(hollow(1, -5))} ${text(last)}L${back.map(text).join("L")}Q${text(hollow(0, 5))} ${text(left[0])}Z`;
};

const NONE = [0, 0, 0, 0];
const LETTERS = {
  A: {
    width: 68,
    blades: [
      {
        line: [
          [
            [38, 0],
            [26, 50],
            [2, 102],
          ],
        ],
        width: 14,
        start: [3, 8, 3, 6],
        end: [6, 2, 5, 10],
      },
      {
        line: [
          [
            [34, 0],
            [48, 50],
            [66, 102],
          ],
        ],
        width: 19,
        start: [5, 4, 4, 14],
        end: [5, 0, 10, 10],
      },
      {
        line: [
          [
            [10, 68],
            [34, 60],
            [62, 66],
          ],
        ],
        width: 9,
        start: [1, 10, 2, 2],
        end: [1, 2, 1, 2],
      },
    ],
  },
  C: {
    width: 66,
    blades: [
      {
        line: [
          [
            [62, 16],
            [30, -14],
            [-8, 30],
            [12, 74],
            [36, 108],
          ],
        ],
        width: 19,
        start: [9, 4, 13, 0],
        end: [2, 8, 2, 10],
        waist: -0.2,
      },
      {
        line: [
          [
            [30, 100],
            [48, 96],
            [62, 74],
          ],
        ],
        width: 12,
        start: NONE,
        end: [4, 2, 6, 12],
      },
    ],
  },
  E: {
    width: 62,
    blades: [
      {
        line: [
          [
            [18, 0],
            [8, 50],
            [18, 100],
          ],
        ],
        width: 18,
        start: [10, 8, 2, 2],
        end: [9, 6, 0, 4],
      },
      {
        line: [
          [
            [14, 8],
            [36, 11],
            [56, 4],
          ],
        ],
        width: 12,
        start: [0, 2, 0, 2],
        end: [13, 0, 5, 12],
      },
      {
        line: [
          [
            [12, 50],
            [32, 51],
            [46, 45],
          ],
        ],
        width: 10,
        start: NONE,
        end: [9, -2, 9, 6],
      },
      {
        line: [
          [
            [14, 94],
            [40, 99],
            [60, 86],
          ],
        ],
        width: 13,
        start: NONE,
        end: [3, 10, 15, 0],
      },
    ],
  },
  L: {
    width: 58,
    blades: [
      {
        line: [
          [
            [18, 0],
            [15, 50],
            [15, 98],
          ],
        ],
        width: 18,
        start: [10, 8, 8, 2],
        end: [9, 0, 0, 6],
      },
      {
        line: [
          [
            [10, 94],
            [32, 98],
            [56, 86],
          ],
        ],
        width: 13,
        start: [2, 4, 0, 0],
        end: [2, 10, 15, 2],
      },
    ],
  },
  M: {
    width: 88,
    blades: [
      {
        line: [
          [
            [14, 0],
            [12, 50],
            [4, 104],
          ],
        ],
        width: 13,
        start: [9, 4, 0, 4],
        end: [8, 2, 4, 8],
      },
      {
        line: [
          [
            [10, -2],
            [26, 44],
            [44, 92],
          ],
        ],
        width: 17,
        start: [3, 10, 4, 0],
        end: [0, 6, 0, 10],
      },
      {
        line: [
          [
            [76, -4],
            [60, 42],
            [44, 90],
          ],
        ],
        width: 11,
        start: [4, 2, 3, 8],
        end: [0, 0, 0, 4],
      },
      {
        line: [
          [
            [74, -4],
            [74, 50],
            [82, 104],
          ],
        ],
        width: 18,
        start: [3, 6, 9, 10],
        end: [6, -2, 10, 12],
      },
    ],
  },
  N: {
    width: 72,
    blades: [
      {
        line: [
          [
            [14, 0],
            [12, 50],
            [4, 104],
          ],
        ],
        width: 14,
        start: [9, 2, 0, 4],
        end: [9, 2, 4, 10],
      },
      {
        line: [
          [
            [10, -4],
            [32, 44],
            [62, 100],
          ],
        ],
        width: 18,
        start: [4, 10, 3, 0],
        end: [2, 8, 0, 16],
      },
      {
        line: [
          [
            [64, -8],
            [58, 46],
            [62, 98],
          ],
        ],
        width: 13,
        start: [4, 10, 9, -2],
        end: [0, 4, 0, 4],
      },
    ],
  },
  R: {
    width: 72,
    blades: [
      {
        line: [
          [
            [18, 0],
            [15, 50],
            [8, 106],
          ],
        ],
        width: 17,
        start: [10, 6, 0, 4],
        end: [9, 0, 6, 12],
      },
      {
        line: [
          [
            [8, 9],
            [66, -8],
            [82, 36],
            [22, 54],
          ],
        ],
        width: 13,
        start: [2, 8, 2, 8],
        end: [2, 2, 4, 2],
        waist: -0.2,
      },
      {
        line: [
          [
            [26, 48],
            [42, 74],
            [68, 106],
          ],
        ],
        width: 17,
        start: [2, 4, 2, 2],
        end: [2, 4, 15, 8],
      },
    ],
  },
  S: {
    width: 62,
    blades: [
      {
        line: [
          [
            [56, 18],
            [44, -14],
            [0, 0],
            [12, 30],
          ],
          [
            [12, 30],
            [22, 54],
            [62, 48],
            [52, 78],
          ],
          [
            [52, 78],
            [42, 108],
            [12, 106],
            [2, 80],
          ],
        ],
        width: 17,
        start: [5, 2, 12, 8],
        end: [12, -2, 6, 16],
        waist: -0.25,
        reach: 0.2,
      },
      {
        line: [
          [
            [28, 100],
            [30, 104],
            [32, 116],
          ],
        ],
        width: 12,
        start: [6, 0, 6, 0],
        end: [-5, 0, -5, 0],
      },
    ],
  },
  T: {
    width: 60,
    blades: [
      {
        line: [
          [
            [-2, 10],
            [30, 3],
            [64, 8],
          ],
        ],
        width: 14,
        start: [13, 0, 4, 12],
        end: [13, 0, 5, 12],
      },
      {
        line: [
          [
            [31, 4],
            [28, 54],
            [34, 104],
          ],
        ],
        width: 18,
        start: NONE,
        end: [12, -8, 0, 14],
      },
    ],
  },
  U: {
    width: 70,
    blades: [
      {
        line: [
          [
            [12, 0],
            [8, 40],
            [2, 86],
            [36, 108],
          ],
        ],
        width: 17,
        start: [10, 2, 5, 10],
        end: [0, 6, 0, 8],
      },
      {
        line: [
          [
            [58, -2],
            [58, 40],
            [68, 86],
            [34, 108],
          ],
        ],
        width: 15,
        start: [9, 8, 7, 2],
        end: [0, 6, 0, 8],
      },
    ],
  },
};

/** Every blade of a line of text that starts at `x` and `y`. No two letters stand quite the same. */
const bladesOf = ({ text, x = 0, y = 0, size = 1, gap, space }) => {
  const blades = [];
  let from = x;
  let index = 0;
  for (const letter of text) {
    if (letter === " ") {
      from += space * size;
      continue;
    }
    const up = (uneven(index * 3 + y) - 0.5) * 7 * size;
    const scale = size * (1 + (uneven(index * 5 + y + 2) - 0.5) * 0.09);
    const turn = (uneven(index + 9 + y) - 0.5) * 4;
    const transform = `translate(${from} ${y + up}) scale(${scale}) rotate(${turn})`;
    for (const one of LETTERS[letter].blades) blades.push({ d: blade(one), transform });
    from += (LETTERS[letter].width + gap) * size;
    index += 1;
  }
  return blades;
};

/** Only the shapes of the letters, in the colour of the page. */
export const plainWords = (page, lines) => {
  for (const one of lines.flatMap(bladesOf)) add(page, "path", one);
};

/** From the side in the shade, over what faces the viewer, to the side in the light. */
const WHITE = [
  "#5c666d",
  "#aab4b9",
  "#8d989e",
  "#9aa5ab",
  "#b4bec3",
  "#cbd3d7",
  "#dfe5e7",
  "#eef1f2",
  "#f7f9f9",
  "#fbfcfc",
  "#ffffff",
  "#ffffff",
  "#ffffff",
  "#ffffff",
  "#ffffff",
  "#fafbfb",
  "#f4f6f7",
];

const FILTER = {
  filterUnits: "userSpaceOnUse",
  x: -80,
  y: -80,
  width: 1500,
  height: 560,
  "color-interpolation-filters": "sRGB",
};

/**
 * Makes flat shapes look like polished bone. As in the border, the blurred shape is a round surface, and the difference
 * between two shifted copies of it tells which side faces the light.
 */
const polish = (place) => {
  const filter = add(place, "filter", { id: "polish", ...FILTER });
  const step = (name, attributes) => add(filter, name, attributes);
  step("feFlood", { "flood-color": "#000", result: "black" });
  step("feGaussianBlur", { in: "SourceAlpha", stdDeviation: 1.6 });
  step("feColorMatrix", {
    values: "0 0 0 1 0  0 0 0 1 0  0 0 0 1 0  0 0 0 1 0",
    result: "surface",
  });
  for (const [result, way] of [
    ["lit", -1],
    ["dark", 1],
  ]) {
    step("feOffset", { in: "surface", dx: way * 1.1, dy: way * 1.5, result: "moved" });
    const merge = step("feMerge", { result });
    for (const input of ["black", "moved"]) add(merge, "feMergeNode", { in: input });
  }
  step("feColorMatrix", {
    in: "dark",
    values: "-1 0 0 0 1  0 -1 0 0 1  0 0 -1 0 1  0 0 0 1 0",
    result: "shade",
  });
  step("feComposite", { in: "lit", in2: "shade", operator: "arithmetic", k2: 1, k3: 1, k4: -0.5 });
  step("feGaussianBlur", { stdDeviation: 0.25 });
  const colours = step("feComponentTransfer", {});
  for (const [index, name] of ["feFuncR", "feFuncG", "feFuncB"].entries())
    add(colours, name, {
      type: "table",
      tableValues: WHITE.map(
        (colour) => parseInt(colour.slice(1 + 2 * index, 3 + 2 * index), 16) / 255,
      ).join(" "),
    });
  step("feComposite", { in2: "SourceAlpha", operator: "in" });
};

/** White letters with a rim as red as the stone on the cards, and a soft dark shadow. */
export const spikyWords = (page, lines) => {
  const place = add(page, "defs", {});
  polish(place);
  add(add(place, "filter", { id: "shadow", ...FILTER }), "feGaussianBlur", { stdDeviation: 4 });
  const blades = lines.flatMap(bladesOf);
  for (const more of [
    {
      fill: "#08080c",
      stroke: "#08080c",
      "stroke-width": 16,
      filter: "url(#shadow)",
      opacity: 0.9,
    },
    { fill: "#3c020c", stroke: "#3c020c", "stroke-width": 11 },
    { fill: "#c21a35", stroke: "#c21a35", "stroke-width": 7 },
    { fill: "#fff", filter: "url(#polish)" },
  ]) {
    const layer = add(page, "g", { "stroke-miterlimit": 3, ...more });
    for (const one of blades) add(layer, "path", one);
  }
};

/** A small neural network with one hidden layer, for yes or no questions. */

export interface Network {
  readonly inputs: number;
  readonly hidden: number;
  readonly outputs: number;
  /** For each hidden cell its weights and its bias, and then the same for each output. */
  readonly weights: ArrayLike<number>;
}

export interface Examples {
  readonly count: number;
  readonly rows: Float32Array;
  /** 1 for yes, 0 for no, and -1 if the question makes no sense there. */
  readonly answers: Float32Array;
}

const sizeOf = ({ inputs, hidden, outputs }: Omit<Network, "weights">): number =>
  hidden * (inputs + 1) + outputs * (hidden + 1);

/** Fills `cells` and `answers` for one row, and leaves the weights alone. */
const think = (
  { inputs, hidden, outputs, weights }: Network,
  rows: Float32Array,
  row: number,
  cells: Float32Array,
  answers: Float32Array,
): void => {
  const first = row * inputs;
  let index = 0;
  for (let cell = 0; cell < hidden; cell++) {
    let sum = 0;
    for (let input = 0; input < inputs; input++)
      sum += (weights[index++] ?? 0) * (rows[first + input] ?? 0);
    sum += weights[index++] ?? 0;
    cells[cell] = sum > 0 ? sum : 0;
  }
  for (let output = 0; output < outputs; output++) {
    let sum = 0;
    for (let cell = 0; cell < hidden; cell++) sum += (weights[index++] ?? 0) * (cells[cell] ?? 0);
    sum += weights[index++] ?? 0;
    answers[output] = 1 / (1 + Math.exp(-sum));
  }
};

/** How likely each question is a yes, for one row after another. */
export const predict = (network: Network, rows: Float32Array): Float32Array => {
  const count = rows.length / network.inputs;
  const cells = new Float32Array(network.hidden);
  const all = new Float32Array(count * network.outputs);
  for (let row = 0; row < count; row++)
    think(
      network,
      rows,
      row,
      cells,
      all.subarray(row * network.outputs, (row + 1) * network.outputs),
    );
  return all;
};

/** The same numbers every time, so that training twice gives the same model. */
export const randomFrom = (seed: number) => (): number => {
  seed = (seed + 0x6d2b79f5) | 0;
  let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
  return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
};

/** Finds how each weight should change for one row, and adds that to `slopes`. */
const study = (
  { inputs, hidden, outputs, weights }: Network,
  input: Float32Array,
  cells: Float32Array,
  guesses: Float32Array,
  answers: Float32Array,
  slopes: Float32Array,
): void => {
  const blame = new Float32Array(hidden);
  for (let output = 0; output < outputs; output++) {
    const answer = answers[output] ?? -1;
    if (answer < 0) continue;
    const error = (guesses[output] ?? 0) - answer;
    const first = hidden * (inputs + 1) + output * (hidden + 1);
    for (let cell = 0; cell < hidden; cell++) {
      slopes[first + cell] = (slopes[first + cell] ?? 0) + error * (cells[cell] ?? 0);
      blame[cell] = (blame[cell] ?? 0) + error * (weights[first + cell] ?? 0);
    }
    slopes[first + hidden] = (slopes[first + hidden] ?? 0) + error;
  }
  for (let cell = 0; cell < hidden; cell++) {
    if (cells[cell] === 0) continue;
    const error = blame[cell] ?? 0;
    const first = cell * (inputs + 1);
    for (let index = 0; index < inputs; index++)
      slopes[first + index] = (slopes[first + index] ?? 0) + error * (input[index] ?? 0);
    slopes[first + inputs] = (slopes[first + inputs] ?? 0) + error;
  }
};

const LEARNING_RATE = 0.002;
/** Pulls weights towards zero, so that the network learns rules and not songs. */
const DECAY = 0.005;

/** Adam, which gives each weight its own pace. */
const makeAdam = (weights: Float32Array) => {
  const speeds = new Float32Array(weights.length);
  const squares = new Float32Array(weights.length);
  let step = 0;
  return (slopes: Float32Array, pace: number): void => {
    step++;
    const slow = 1 - 0.9 ** step;
    const slower = 1 - 0.999 ** step;
    for (const [index, slope] of slopes.entries()) {
      const speed = 0.9 * (speeds[index] ?? 0) + 0.1 * slope;
      const square = 0.999 * (squares[index] ?? 0) + 0.001 * slope * slope;
      speeds[index] = speed;
      squares[index] = square;
      const weight = weights[index] ?? 0;
      const move = speed / slow / (Math.sqrt(square / slower) + 1e-8) + DECAY * weight;
      weights[index] = weight - LEARNING_RATE * pace * move;
    }
  };
};

const BATCH = 64;
/** Part of the inputs is hidden in each step, so that the network does not rely on single ones. */
const DROPOUT = 0.15;

export const train = (
  layers: Omit<Network, "weights">,
  { count, rows, answers }: Examples,
  epochs: number,
): Network => {
  const { inputs, hidden, outputs } = layers;
  const random = randomFrom(1);
  const weights = Float32Array.from({ length: sizeOf(layers) }, () => (random() - 0.5) * 0.2);
  const network = { ...layers, weights };
  const adjust = makeAdam(weights);
  const slopes = new Float32Array(weights.length);
  const cells = new Float32Array(hidden);
  const guesses = new Float32Array(outputs);
  const order = Uint32Array.from({ length: count }, (_, index) => index);
  for (let epoch = 0; epoch < epochs; epoch++) {
    for (let index = count - 1; index > 0; index--) {
      const other = Math.floor(random() * (index + 1));
      [order[index], order[other]] = [order[other] ?? 0, order[index] ?? 0];
    }
    for (let start = 0; start < count; start += BATCH) {
      slopes.fill(0);
      for (const row of order.subarray(start, start + BATCH)) {
        const input = rows
          .subarray(row * inputs, (row + 1) * inputs)
          .map((value) => (random() < DROPOUT ? 0 : value / (1 - DROPOUT)));
        think(network, input, 0, cells, guesses);
        const own = answers.subarray(row * outputs, (row + 1) * outputs);
        study(network, input, cells, guesses, own, slopes);
      }
      adjust(
        slopes.map((slope) => slope / BATCH),
        1 - epoch / epochs,
      );
    }
  }
  return network;
};

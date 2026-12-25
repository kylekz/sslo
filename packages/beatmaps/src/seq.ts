/**
 * Reads and writes .seq chart files. It works out all the header fields from the tempo and the events, as docs/charts.md
 * describes them. That makes writing new charts possible.
 */

export const TICKS_PER_BEAT = 256;

/** The ticks in a beat where notes can be. Thirds of a beat are rounded down, as in the original charts. */
export type Places = ReadonlyArray<number>;

/** The tick of a place, counted from the start of the song. */
export const tickOf = (place: number, places: Places): number => {
  const beat = Math.floor(place / places.length);
  return beat * TICKS_PER_BEAT + (places[place - beat * places.length] ?? 0);
};

export const nearestPlace = (tick: number, places: Places): number => {
  const beat = Math.floor(tick / TICKS_PER_BEAT);
  const away = [...places, TICKS_PER_BEAT].map((place) =>
    Math.abs(tick - beat * TICKS_PER_BEAT - place),
  );
  return beat * places.length + away.indexOf(Math.min(...away));
};

const LAYOUT = 102;
const OBJECTS = 256;
const CHANNELS = 32;
/** The number of the object that holds the name of the audio file. */
const AUDIO = 1;

/** A stretch of the song with the same speed. */
export interface Tempo {
  readonly ticks: number;
  readonly bpm: number;
  readonly beatsPerBar: number;
}

export interface SeqEvent {
  readonly tick: number;
  readonly channel: number;
  readonly object: number;
  readonly property: number;
}

export interface Seq {
  /** 104, 107 or 113, which decides how many lanes the game shows. */
  readonly type: number;
  readonly tempos: ReadonlyArray<Tempo>;
  readonly audioName: string;
  readonly events: ReadonlyArray<SeqEvent>;
}

/** The original editor rounded to 0.1 ms with 32-bit floats, and this gives the same last digit. */
const roundSeconds = (seconds: number): number =>
  Math.fround(Math.round(Math.fround(Math.fround(seconds) * 10_000)) * Math.fround(0.0001));

class Writer {
  private readonly parts: Array<Uint8Array> = [];

  private put(size: number, set: (view: DataView) => void): this {
    const view = new DataView(new ArrayBuffer(size));
    set(view);
    this.parts.push(new Uint8Array(view.buffer));
    return this;
  }

  int(...values: ReadonlyArray<number>): this {
    for (const value of values) this.put(4, (view) => view.setInt32(0, value, true));
    return this;
  }

  float(...values: ReadonlyArray<number>): this {
    for (const value of values) this.put(4, (view) => view.setFloat32(0, value, true));
    return this;
  }

  double(...values: ReadonlyArray<number>): this {
    for (const value of values) this.put(8, (view) => view.setFloat64(0, value, true));
    return this;
  }

  bytes(value: Uint8Array): this {
    this.parts.push(value);
    return this;
  }

  finish(): Uint8Array {
    const joined = new Uint8Array(this.parts.reduce((sum, { length }) => sum + length, 0));
    let position = 0;
    for (const part of this.parts) {
      joined.set(part, position);
      position += part.length;
    }
    return joined;
  }
}

export const encodeSeq = ({ type, tempos, audioName, events }: Seq): Uint8Array => {
  const perChannel = Array.from({ length: CHANNELS }, () => 0);
  for (const { channel } of events) perChannel[channel] = (perChannel[channel] ?? 0) + 1;

  let tick = 0;
  let seconds = 0;
  let previousMeasures = 0;
  const rows = tempos.map(({ ticks, bpm, beatsPerBar }) => {
    const beatsPerSecond = bpm / 60;
    const ticksPerSecond = beatsPerSecond * TICKS_PER_BEAT;
    const ticksPerBar = beatsPerBar * TICKS_PER_BEAT;
    const row = {
      tick,
      tickEnd: tick + ticks,
      start: seconds,
      end: roundSeconds(seconds + ticks / ticksPerSecond),
      measureStart: previousMeasures,
      measures: Math.ceil(ticks / ticksPerBar),
      bpm,
      beatsPerBar,
      beatsPerSecond,
      ticksPerSecond,
      ticksPerBar,
    };
    tick = row.tickEnd;
    seconds = row.end;
    previousMeasures = row.measures;
    return row;
  });

  const writer = new Writer()
    .int(LAYOUT, tick)
    .double(seconds)
    .int(TICKS_PER_BEAT, 0)
    .double(1 / TICKS_PER_BEAT)
    .int(rows.length, OBJECTS, CHANNELS, events.length)
    .int(rows.reduce((sum, { measures }) => sum + measures, 0))
    .int(Math.ceil(tick / TICKS_PER_BEAT), type, 0);
  for (const row of rows) {
    writer
      .int(row.tick, row.tickEnd)
      .float(row.start, row.end)
      .double(row.bpm)
      .int(row.beatsPerBar, 0)
      .double(1 / row.beatsPerBar, 1 / row.ticksPerBar)
      .int(row.ticksPerBar, 0)
      .double(row.beatsPerSecond, 1 / row.beatsPerSecond)
      .double(row.ticksPerSecond, 1 / row.ticksPerSecond)
      .double(row.beatsPerSecond / row.beatsPerBar, row.beatsPerBar / row.beatsPerSecond)
      .int(row.measureStart, row.measures);
  }
  const audio = new TextEncoder().encode(`${audioName}\0\0`);
  for (let index = 0; index < OBJECTS; index++) {
    const data = index === AUDIO ? audio : new Uint8Array();
    writer.int(data.length).bytes(data).int(0);
  }
  for (const count of perChannel) writer.int(count, 0);
  for (const event of events)
    writer.int(event.tick, 0, event.channel, event.object, event.property, 0);
  return writer.finish();
};

export const decodeSeq = (bytes: Uint8Array): Seq => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let position = 0;
  const int = (): number => view.getInt32((position += 4) - 4, true);
  const skip = (size: number): void => {
    position += size;
  };

  const layout = int();
  if (layout !== LAYOUT) throw new Error(`unknown layout ${layout}`);
  skip(28);
  const [tempoCount, objectCount, channelCount, eventCount] = [int(), int(), int(), int()];
  skip(8);
  const type = int();
  skip(4);
  const tempos = Array.from({ length: tempoCount }, () => {
    const ticks = -int() + int();
    skip(8);
    const bpm = view.getFloat64(position, true);
    skip(8);
    const beatsPerBar = int();
    skip(84);
    return { ticks, bpm, beatsPerBar };
  });
  let audioName = "";
  for (let index = 0; index < objectCount; index++) {
    const size = int();
    if (index === AUDIO) {
      const name = bytes.subarray(position, position + size);
      audioName = new TextDecoder().decode(name).replace(/\0+$/, "");
    }
    skip(size + 4);
  }
  skip(channelCount * 8);
  const events = Array.from({ length: eventCount }, () => {
    const tick = int();
    skip(4);
    const event = { tick, channel: int(), object: int(), property: int() };
    skip(4);
    return event;
  });
  if (position !== bytes.length) throw new Error(`${bytes.length - position} unread bytes`);
  return { type, tempos, audioName, events };
};

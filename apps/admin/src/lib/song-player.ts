import { SAMPLE_RATE, type Sound, toSound } from "@sslo/beatmaps/audio";

/** Every browser decodes audio itself. The bytes are copied, because decoding takes them away. */
const decode = (bytes: ArrayBuffer, rate: number): Promise<AudioBuffer> =>
  new OfflineAudioContext(2, 1, rate).decodeAudioData(bytes.slice(0));

/** The song the way the generator listens to it. */
export const decodeSound = async (bytes: ArrayBuffer): Promise<Sound> => {
  const song = await decode(bytes, SAMPLE_RATE);
  return toSound(
    song.getChannelData(0),
    song.getChannelData(Math.min(1, song.numberOfChannels - 1)),
  );
};

/** The loudest sample of each hundredth of a second, to draw the song. */
export const PEAKS_PER_SECOND = 100;

const findPeaks = (song: AudioBuffer): Float32Array => {
  const samples = song.getChannelData(0);
  const size = song.sampleRate / PEAKS_PER_SECOND;
  return Float32Array.from({ length: Math.floor(samples.length / size) }, (_, index) =>
    samples
      .subarray(Math.floor(index * size), Math.floor((index + 1) * size))
      .reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0),
  );
};

/** Gives the sound card a moment, so that the first sounds are not cut off. */
const HEAD_START = 0.05;

/** Plays a song with a click on every note. Both follow the clock of the sound card, so they never drift apart. */
export const openSong = async (bytes: ArrayBuffer) => {
  const song = await decode(bytes, 44_100);
  const context = new AudioContext();
  let sounds: ReadonlyArray<AudioScheduledSourceNode> = [];
  /** The time of the sound card at which the song began, or undefined while it does not play. */
  let startedAt: number | undefined;
  let position = 0;

  const now = (): number =>
    startedAt === undefined
      ? position
      : Math.min(song.duration, Math.max(0, context.currentTime - startedAt));

  const click = (time: number): AudioScheduledSourceNode => {
    const sound = new OscillatorNode(context, { frequency: 1_800 });
    const volume = new GainNode(context);
    volume.gain.setValueAtTime(0.35, time);
    volume.gain.exponentialRampToValueAtTime(0.001, time + 0.04);
    sound.connect(volume).connect(context.destination);
    sound.start(time);
    sound.stop(time + 0.05);
    return sound;
  };

  const pause = (): void => {
    position = now();
    startedAt = undefined;
    for (const sound of sounds) sound.stop();
    sounds = [];
  };

  return {
    duration: song.duration,
    peaks: findPeaks(song),
    now,
    isPlaying: () => startedAt !== undefined,
    /** Plays from where it is. `clicks` are times in the song. */
    play: (clicks: Iterable<number>): void => {
      pause();
      if (position >= song.duration) position = 0;
      // Browsers only allow sound after a click on the page
      void context.resume();
      const begin = context.currentTime + HEAD_START;
      const origin = begin - position;
      const source = new AudioBufferSourceNode(context, { buffer: song });
      source.connect(context.destination);
      source.start(begin, position);
      sounds = [
        source,
        ...Array.from(new Set(clicks))
          .filter((time) => time >= position)
          .map((time) => click(origin + time)),
      ];
      startedAt = origin;
    },
    pause,
    jump: (seconds: number): void => {
      pause();
      position = Math.min(song.duration, Math.max(0, seconds));
    },
    close: (): void => {
      pause();
      void context.close();
    },
  };
};
export type SongPlayer = Awaited<ReturnType<typeof openSong>>;

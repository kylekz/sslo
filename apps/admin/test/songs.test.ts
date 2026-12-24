import { ContentEditor } from "@/lib/server/contentEditor.server";
import { type SongFacts, SongLibrary, type SongUpload } from "@/lib/server/songLibrary.server";
import { assert, layer } from "@effect/vitest";
import { BOARDS, type Level, toSeq } from "@sslo/beatmaps/chart";
import { encodeSeq, TICKS_PER_BEAT } from "@sslo/beatmaps/seq";
import { Database } from "@sslo/database/Database";
import { groups, songFiles } from "@sslo/database/schema";
import { Effect } from "effect";
import { addAdmin, errorOf, PLUS, png, TestPanel } from "./TestPanel.ts";

const HI_HIGH = 1;
const SECONDS = 60;

/** The first and the last page of an Ogg Vorbis file, without any sound. */
const ogg = (seconds: number, content = 0): Uint8Array => {
  const file = new Uint8Array(200);
  const view = new DataView(file.buffer);
  const write = (text: string, at: number) => file.set(new TextEncoder().encode(text), at);
  write("OggS", 0);
  file[26] = 1;
  write("\u0001vorbis", 28);
  file[39] = 2;
  view.setUint32(40, 44_100, true);
  write("OggS", 120);
  view.setBigInt64(126, BigInt(seconds * 44_100), true);
  file[199] = content;
  return file;
};

/** A chart with some taps, one for each beat from the second bar on. */
const chart = (level: Level, notes: number, seconds = SECONDS): Uint8Array =>
  encodeSeq(
    toSeq({
      level,
      tempos: [{ ticks: seconds * 2 * TICKS_PER_BEAT + 1, bpm: 120, beatsPerBar: 4 }],
      audioName: "song.ogg",
      notes: Array.from({ length: notes }, (_, index) => ({
        tick: (index + 4) * TICKS_PER_BEAT,
        lane: BOARDS[level].lanes[0],
        joints: [],
      })),
    }),
  );

const charts = (easy = 10) => ({
  easy: chart("easy", easy),
  normal: chart("normal", 20),
  hard: chart("hard", 30),
});

const upload = (changes: Partial<SongUpload> = {}): SongUpload => ({
  audio: ogg(SECONDS),
  preview: ogg(12),
  ...charts(),
  ...changes,
});

const GODDESS: SongFacts = {
  name: "Goddess",
  trackNumber: 4,
  releasedOn: "2025-06-13",
  genre: 0,
};

const kinds = Effect.gen(function* () {
  const { changes } = yield* (yield* ContentEditor).read();
  // The first draft also suggests song rewards
  return changes.map(({ kind }) => kind).filter((kind) => kind !== "song_rewards");
});

const publish = Effect.fnUntraced(function* (admin: Effect.Success<ReturnType<typeof addAdmin>>) {
  const editor = yield* ContentEditor;
  yield* editor.publish(admin, (yield* editor.read()).version);
});

layer(TestPanel)("Song library", (it) => {
  it.effect("adds a song, counts its notes, and publishes it", () =>
    Effect.gen(function* () {
      const library = yield* SongLibrary;
      const mina = yield* addAdmin("Mina");
      const code = yield* library.create(mina, GODDESS, PLUS, upload());
      assert.strictEqual(code, 30_001);
      const song = yield* library.find(code);
      assert.deepInclude(song, { name: "Goddess", isLive: false, isOurs: true });
      assert.deepInclude(song?.details, {
        trackNumber: 4,
        easyNotes: 10,
        normalNotes: 20,
        hardNotes: 30,
      });
      assert.approximately(song?.details?.seconds ?? 0, SECONDS, 0.01);
      // Its album already has a picture, which comes with the original game
      assert.deepInclude(song?.group.look, { colour: "#1c3f43" });
      assert.deepStrictEqual(yield* kinds, ["song_added"]);

      yield* publish(mina);
      assert.deepStrictEqual(yield* kinds, []);
      assert.isTrue((yield* library.find(code))?.isLive);
      assert.strictEqual(yield* errorOf(library.remove(mina, code)), "Refused");
      yield* library.setHidden(mina, code, true);
      assert.deepStrictEqual(yield* kinds, ["song_hidden"]);
      yield* library.setHidden(mina, code, false);
    }),
  );

  it.effect("refuses files that the game could not play", () =>
    Effect.gen(function* () {
      const library = yield* SongLibrary;
      const admin = yield* addAdmin("Theo");
      const { db } = yield* Database;
      const before = yield* db.$count(songFiles);
      const reasonFor = (changes: Partial<SongUpload>) =>
        Effect.map(
          Effect.flip(library.create(admin, GODDESS, PLUS, upload(changes))),
          ({ reason }) => reason,
        );
      const mp3 = new TextEncoder().encode("ID3");
      assert.strictEqual(yield* reasonFor({ audio: mp3 }), "unusable_audio");
      assert.strictEqual(yield* reasonFor({ preview: ogg(90) }), "unusable_audio");
      assert.strictEqual(yield* reasonFor({ easy: chart("hard", 10) }), "unusable_chart");
      assert.strictEqual(yield* reasonFor({ hard: mp3 }), "unusable_chart");
      assert.strictEqual(yield* reasonFor({ hard: chart("hard", 30, 90) }), "other_song");
      assert.strictEqual(yield* db.$count(songFiles), before);
      assert.strictEqual((yield* library.list()).length, 2);
    }),
  );

  it.effect("replaces only the charts, and serves the new ones", () =>
    Effect.gen(function* () {
      const library = yield* SongLibrary;
      const admin = yield* addAdmin("Yuna");
      const code = yield* library.create(admin, { ...GODDESS, name: "Icarus" }, PLUS, upload());
      const details = Effect.map(library.find(code), (song) => song?.details ?? null).pipe(
        Effect.flatMap(Effect.fromNullishOr),
      );
      const before = yield* details;
      yield* library.putCharts(admin, code, charts(11));
      const after = yield* details;
      assert.strictEqual(after.easyNotes, 11);
      assert.strictEqual(after.audio, before.audio);
      assert.strictEqual(after.hard, before.hard);
      assert.notStrictEqual(after.easy, before.easy);
      assert.deepStrictEqual(yield* library.readFile(after.easy), chart("easy", 11));
      // The old one is still there, because an earlier publication could show it
      assert.isDefined(yield* library.readFile(before.easy));
      yield* library.remove(admin, code);
      assert.isUndefined(yield* library.find(code));
    }),
  );

  it.effect("gives a song of the original game a new recording, and keeps its facts", () =>
    Effect.gen(function* () {
      const library = yield* SongLibrary;
      const admin = yield* addAdmin("Jisoo");
      assert.deepInclude(yield* library.find(HI_HIGH), { isOurs: false, isLive: true });
      yield* library.putRecording(admin, HI_HIGH, upload());
      const song = yield* library.find(HI_HIGH);
      assert.isTrue(song?.isOurs);
      assert.deepInclude(song.details, { trackNumber: 2, releasedOn: "2018-08-20", easyNotes: 10 });
      assert.deepStrictEqual(yield* kinds, ["song_recorded"]);
      yield* library.changeFacts(admin, HI_HIGH, { ...GODDESS, name: "Hi High (2026)" });
      assert.deepStrictEqual(yield* kinds, ["song_recorded", "song_changed"]);
      assert.strictEqual(yield* errorOf(library.remove(admin, HI_HIGH)), "Refused");
    }),
  );

  it.effect("holds songs of a new album back until it has a picture for the list", () =>
    Effect.gen(function* () {
      const library = yield* SongLibrary;
      const admin = yield* addAdmin("Sora");
      const { db } = yield* Database;
      const icarus = 50_001;
      const picture = "/icarus.png";
      yield* db.insert(groups).values({
        code: icarus,
        name: "Club Icarus",
        emblem: picture,
        cover: picture,
        background: picture,
      });
      const code = yield* library.create(admin, GODDESS, icarus, upload());
      assert.isNull((yield* library.find(code))?.group.look);
      const { waiting } = yield* (yield* ContentEditor).read();
      assert.deepInclude(waiting, { kind: "song", name: "Goddess", reason: "no_album_picture" });

      const look = { picture: png("album", 1), colour: "#102030", textColour: "#ffffff" };
      yield* library.putLook(admin, icarus, look);
      const first = (yield* library.find(code))?.group.look;
      assert.deepInclude(first, { colour: "#102030" });
      yield* library.putLook(admin, icarus, { ...look, picture: undefined, colour: "#d9478a" });
      assert.deepEqual((yield* library.find(code))?.group.look, {
        picture: first?.picture ?? "",
        colour: "#d9478a",
        textColour: "#ffffff",
      });
      const after = yield* (yield* ContentEditor).read();
      assert.notInclude(
        after.waiting.map(({ kind }) => kind),
        "song",
      );
    }),
  );
});

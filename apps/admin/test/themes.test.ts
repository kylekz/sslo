import { ContentEditor } from "@/lib/server/contentEditor.server";
import { ThemeLibrary } from "@/lib/server/themeLibrary.server";
import { assert, layer } from "@effect/vitest";
import { PICTURE_SIZES, type PictureKind } from "@sslo/content/customThemes";
import { Database } from "@sslo/database/Database";
import { cardDesigns, pictures } from "@sslo/database/schema";
import { asc, eq } from "drizzle-orm";
import { Effect } from "effect";
import { addAdmin, addOriginalTheme, errorOf, TestPanel } from "./TestPanel.ts";

/** The first bytes of a PNG file, which is as far as the server looks. */
const png = (
  kind: PictureKind,
  content: number,
  size: { readonly width: number; readonly height: number } = PICTURE_SIZES[kind],
): Uint8Array => {
  const file = new Uint8Array(40);
  file.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const header = new DataView(file.buffer);
  header.setUint32(16, size.width);
  header.setUint32(20, size.height);
  file[39] = content;
  return file;
};

const look = (name: string) => ({
  name,
  frame: 0,
  smallName: png("smallName", 1),
  largeName: png("largeName", 1),
});

const card = (theme: number, member: number, isPrism: boolean, content: number) => ({
  theme,
  member,
  isPrism,
  small: png("smallCard", content),
  large: png("largeCard", content),
});

const PLUS = 1001;
const [HEEJIN, HYUNJIN] = [1001, 1002];
const week = { startsOn: "2026-12-28", endsOn: "2027-01-04" };

layer(TestPanel)("Theme library", (it) => {
  it.effect("gives a member both cards, and lets the prism one have its own picture", () =>
    Effect.gen(function* () {
      const library = yield* ThemeLibrary;
      const { db } = yield* Database;
      const admin = yield* addAdmin("Mina");
      const code = yield* library.create(admin, PLUS, look("Orbit"));
      const cards = Effect.map(
        db
          .select()
          .from(cardDesigns)
          .where(eq(cardDesigns.themeCode, code))
          .orderBy(asc(cardDesigns.code)),
        (rows) => rows.map(({ largePicture }) => largePicture),
      );

      yield* library.putCard(card(code, HYUNJIN, false, 1));
      const [normal, prism] = yield* cards;
      assert.strictEqual(normal, prism);

      yield* library.putCard(card(code, HYUNJIN, true, 2));
      const [stillNormal, ownPrism] = yield* cards;
      assert.strictEqual(stillNormal, normal);
      assert.notStrictEqual(ownPrism, normal);

      yield* library.putCard(card(code, HYUNJIN, false, 3));
      const [newNormal, samePrism] = yield* cards;
      assert.notStrictEqual(newNormal, normal);
      assert.strictEqual(samePrism, ownPrism);

      yield* library.removeCards(code, HYUNJIN);
      assert.deepStrictEqual(yield* cards, []);
    }),
  );

  it.effect("refuses pictures that could crash the game", () =>
    Effect.gen(function* () {
      const library = yield* ThemeLibrary;
      const admin = yield* addAdmin("Theo");
      const code = yield* library.create(admin, PLUS, look("Sizes"));
      const wrong = card(code, HEEJIN, false, 1);
      const refused = [
        { ...wrong, small: png("smallCard", 1, { width: 86, height: 120 }) },
        { ...wrong, large: new Uint8Array(500) },
        { ...wrong, large: new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>") },
      ];
      for (const upload of refused) {
        assert.strictEqual(yield* errorOf(library.putCard(upload)), "UnusablePicture");
      }
      const { db } = yield* Database;
      assert.strictEqual(yield* db.$count(cardDesigns, eq(cardDesigns.themeCode, code)), 0);
    }),
  );

  it.effect("keeps a theme as it is once it was published", () =>
    Effect.gen(function* () {
      const library = yield* ThemeLibrary;
      const editor = yield* ContentEditor;
      const admin = yield* addAdmin("Kai");
      const code = yield* library.create(admin, PLUS, look("Final"));
      const publish = Effect.flatMap(editor.read(), ({ version }) =>
        editor.publish(admin, version),
      );

      assert.strictEqual(
        yield* errorOf(editor.addTheme(admin, { release: code, ...week })),
        "ThemeNotReady",
      );
      yield* library.putCard(card(code, HEEJIN, false, 1));
      yield* editor.addTheme(admin, { release: code, ...week });
      assert.strictEqual(yield* errorOf(library.remove(admin, code)), "ThemeIsScheduled");

      yield* library.removeCards(code, HEEJIN);
      assert.strictEqual(yield* errorOf(publish), "ThemeNotReady");
      yield* library.putCard(card(code, HEEJIN, false, 1));
      assert.strictEqual(yield* errorOf(publish), "ThemeNotReady");
      const pack = png("shopPack", 1);
      yield* library.putShopPictures(code, {
        ten: pack,
        one: pack,
        backdrop: png("shopBackdrop", 1),
      });
      yield* publish;

      const refusals = yield* Effect.all([
        errorOf(library.putCard(card(code, HYUNJIN, false, 1))),
        errorOf(library.removeCards(code, HEEJIN)),
        errorOf(library.changeLook(admin, code, look("Other"))),
        errorOf(library.remove(admin, code)),
      ]);
      assert.deepStrictEqual([...new Set(refusals)], ["ThemeIsFinal"]);
      assert.isFalse((yield* library.find(code))?.isEditable);
    }),
  );

  it.effect("never touches the original themes", () =>
    Effect.gen(function* () {
      const library = yield* ThemeLibrary;
      const admin = yield* addAdmin("Lee");
      yield* addOriginalTheme(1002);
      assert.strictEqual(
        yield* errorOf(library.putCard(card(1002, HEEJIN, false, 1))),
        "ThemeIsFinal",
      );
      assert.strictEqual(yield* errorOf(library.remove(admin, 1002)), "ThemeIsFinal");
    }),
  );

  it.effect("gives two admins different numbers, and stores the same picture once", () =>
    Effect.gen(function* () {
      const library = yield* ThemeLibrary;
      const { db } = yield* Database;
      const admin = yield* addAdmin("Two");
      const codes = yield* Effect.all(
        ["A", "B", "C"].map((name) => library.create(admin, PLUS, look(name))),
        { concurrency: "unbounded" },
      );
      assert.strictEqual(new Set(codes).size, 3);
      const before = yield* db.$count(pictures);
      yield* library.create(admin, PLUS, look("D"));
      assert.strictEqual(yield* db.$count(pictures), before);
    }),
  );
});

import { catalogNames } from "@sslo/content/boxes";
import { Cache, Context, Duration, Effect, Exit, FileSystem, Layer, Schema } from "effect";
import { createCipheriv, createDecipheriv } from "node:crypto";
import { AppConfig } from "../AppConfig.ts";
import { Content } from "../http/Content.ts";
import { artistPackEdits } from "./artistPackTables.ts";
import { bundleEdits } from "./bundleTables.ts";
import { catalogEdits } from "./catalogTables.ts";
import { eventEdits, eventTexts } from "./eventTables.ts";
import { LiveContent, type Revision } from "./LiveContent.ts";
import { regularMissionEdits } from "./missionTables.ts";
import { profileEdits } from "./profileTables.ts";
import { makePassLooks, makeRewardLooks } from "./rewardLooks.ts";
import { shopEdits } from "./shopTables.ts";
import { checksum, type Edit, Rows, type Table, TABLES } from "./tables.ts";
import { makeTextBook } from "./textBook.ts";
import { wallpaperEdits } from "./wallpaperTables.ts";

/** Stands in for pictures that nobody has any more. */
const BLANK_PICTURE = "blank.png";

const make = Effect.gen(function* () {
  const files = yield* FileSystem.FileSystem;
  const { gameKey } = yield* AppConfig;
  const { assetContext, find } = yield* Content;
  const live = yield* LiveContent;

  /** The address below which the game downloads its files. */
  const base = assetContext.context.CdnAddress?.file ?? "";

  const decrypt = (file: Uint8Array): string => {
    const cipher = createDecipheriv("aes-256-ecb", gameKey, null);
    const encrypted = Buffer.from(
      Buffer.from(Bun.gunzipSync(new Uint8Array(file))).toString(),
      "base64",
    );
    return Buffer.concat([cipher.update(encrypted), cipher.final()]).toString();
  };

  const encrypt = (text: string): Uint8Array => {
    const cipher = createCipheriv("aes-256-ecb", gameKey, null);
    const encrypted = Buffer.concat([cipher.update(text), cipher.final()]).toString("base64");
    return Bun.gzipSync(Buffer.from(encrypted));
  };

  /** The table as the toolkit built it, which already has our own address in its links. */
  const read = Effect.fnUntraced(function* (table: Table) {
    const file = find(`/tables/${table}.json.gz`);
    if (file === undefined) return yield* Effect.die(`there is no table ${table}`);
    return yield* Schema.decodeUnknownEffect(Rows)(decrypt(yield* files.readFile(file)));
  }, Effect.orDie);

  const hasPicture = (url: string): boolean => {
    const { pathname } = new URL(url);
    const localized = pathname.replace(/^\/cdn/, "").replace(/\.png$/i, "_enUS.png");
    return find(decodeURI(localized))?.endsWith(BLANK_PICTURE) === false;
  };

  /** The game keeps a picture under the number of its card, and only asks again when the one after ?v= changes. */
  const addressOf = (path: string): string => {
    const url = new URL(path.slice(1), base);
    url.searchParams.set("v", `${checksum(path)}`);
    return url.href;
  };

  const editsOf = Effect.fnUntraced(function* (revision: Revision) {
    const texts = makeTextBook(yield* read("lcd"));
    const looks = makeRewardLooks(yield* read("emd"), catalogNames(revision.catalog));
    const passLooks = makePassLooks(yield* read("fpr"), yield* read("ppr"));
    const tools = { addressOf, texts, looks, passLooks };
    // These find out which texts are new, so they come before the table with all texts
    const missions = [...eventEdits(revision, tools), ...regularMissionEdits(revision, tools)];
    const store = [wallpaperEdits, profileEdits, artistPackEdits, bundleEdits].map((make) =>
      make(live.original.catalog, revision, addressOf),
    );
    return [
      ...shopEdits(revision, addressOf, hasPicture),
      ...missions,
      ...store.flatMap(({ edits }) => edits),
      ...catalogEdits(
        live.original.catalog,
        revision.catalog,
        { people: yield* read("atd"), groupRows: yield* read("grd") },
        [...eventTexts(revision), ...store.flatMap((made) => made.texts), ...texts.added],
        addressOf,
      ),
    ];
  });

  const build = Effect.fn("LiveTables.build")(function* (revision: Revision) {
    const edits: ReadonlyArray<Edit> =
      revision.id === live.original.id ? [] : yield* editsOf(revision);
    const tables = (yield* Effect.forEach(
      Map.groupBy(edits, ({ table }) => table),
      Effect.fnUntraced(function* ([table, all]) {
        const before = yield* read(table);
        const rows = all.reduce((changed, { edit }) => edit(changed), before);
        const isSame =
          rows.length === before.length && rows.every((row, index) => row === before[index]);
        if (isSame) return undefined;
        const text = JSON.stringify(rows);
        return { table, version: checksum(text), file: encrypt(text) };
      }),
    )).filter((table) => table !== undefined);
    const context = {
      ...assetContext.context,
      ...Object.fromEntries(
        tables.map(({ table, version }) => [
          TABLES[table],
          // The number keeps older tables available to players who are still downloading them
          { file: `${base}tables/r${revision.id}/${table}.json.gz`, version },
        ]),
      ),
    };
    return {
      assetContext:
        tables.length === 0
          ? assetContext
          : { version: checksum(JSON.stringify(context)), context },
      files: new Map(tables.map(({ table, file }) => [`${table}.json.gz`, file])),
    };
  });

  /** Building takes a moment and always gives the same result, but each one takes up many megabytes. */
  const built = yield* Cache.makeWith(
    Effect.fnUntraced(function* (revisionId: number) {
      const revision = yield* live.find(revisionId);
      return yield* build(revision ?? (yield* Effect.die(`there is no revision ${revisionId}`)));
    }),
    {
      capacity: 5,
      timeToLive: (exit) => (Exit.isSuccess(exit) ? Duration.infinity : Duration.zero),
    },
  );

  return {
    /** Lists every table and where to download it. */
    assetContext: live.current.pipe(
      Effect.flatMap(({ id }) => Cache.get(built, id)),
      Effect.map((tables) => tables.assetContext),
    ),
    /** A table as it was in one revision. Strangers can ask for any number, so old ones are not built again. */
    file: Effect.fn("LiveTables.file")(function* (revisionId: number, name: string) {
      if (!(yield* live.isRecent(revisionId))) return undefined;
      return (yield* Cache.get(built, revisionId)).files.get(name);
    }),
  };
});

/** The game's data tables with everything the admin panel published. */
export class LiveTables extends Context.Service<LiveTables, Effect.Success<typeof make>>()(
  "@sslo/server/content/LiveTables",
) {
  static readonly layer = Layer.effect(LiveTables, make);
}

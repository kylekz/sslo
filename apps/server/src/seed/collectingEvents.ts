import { ORIGINAL_BOXES } from "@sslo/content/boxes";
import { PERIOD } from "@sslo/content/events";
import { Database } from "@sslo/database/Database";
import { collectingEvents } from "@sslo/database/schema";
import { Effect, Schema } from "effect";
import { readTable } from "../catalog/Catalog.ts";
import { COLLECTING } from "../content/eventTables.ts";
import { pathOf } from "./collectibles.ts";
import type { ContentKind } from "./kinds.ts";

/** The list of all kinds of events in the game. */
const EventRow = Schema.Struct({
  code: Schema.Int,
  eventType: Schema.Int,
  /** The row in the table for this kind of event. */
  eventCode: Schema.Int,
  eventNameLocale: Schema.Int,
  helpDescLocale: Schema.Int,
  eventImageMain: Schema.String,
});

const CollectingRow = Schema.Struct({
  code: Schema.Int,
  TitleLocale: Schema.Int,
  itemLocale: Schema.Int,
  eventDescLocale: Schema.Int,
  eventItemImage: Schema.String,
  eventBgImage: Schema.String,
  /** The price of a normal box in items, and of a premium one in items and in diamonds. */
  openItemValue1: Schema.Int,
  openItemValue2: Schema.Int,
  openItemValue3: Schema.Int,
  /** In hours. */
  openItemCooltime2: Schema.Int,
  openItemMaxcount: Schema.Int,
});

const TextRow = Schema.Struct({
  code: Schema.Int,
  enUS: Schema.NullOr(Schema.String),
  koKR: Schema.NullOr(Schema.String),
});

/** Such as "Dec 15 (Thu) ~ Jan 5 (Thu) 2 PM KST", and the same in Korean. */
const PERIODS = /[A-Z][a-z]{2} \d+ \([A-Z][a-z]{2}\) ~ .+ KST|\d+\. \d+\.? \(.\) ~ .+까지/;

/** Colours are the same for all events, so they are added again when an event goes into the game. */
const COLOURS = /<\/?color[^>]*>/g;

const clean = (text: string): string =>
  text.replaceAll(COLOURS, "").replace(PERIODS, PERIOD).trim();

/** The events of the original game, without their dates. All of them had the same boxes. */
const addOriginals = Effect.gen(function* () {
  const { db } = yield* Database;
  const tables = yield* Effect.all({
    texts: readTable("lcd", TextRow),
    list: readTable("emt", EventRow),
    events: readTable("cet", CollectingRow),
  });
  const texts = new Map(tables.texts.map((text) => [text.code, text]));
  const textOf = (code: number) => {
    const { enUS, koKR } = texts.get(code) ?? {};
    return { english: clean(enUS ?? "Unknown"), korean: koKR == null ? null : clean(koKR) };
  };

  yield* db.insert(collectingEvents).values(
    tables.events.map((event) => {
      // The first event is older than the list, so it has no banner and no help
      const listed = tables.list.find(
        ({ eventType, eventCode }) => eventType === COLLECTING && eventCode === event.code,
      );
      const name = textOf(listed?.eventNameLocale ?? event.TitleLocale);
      const item = textOf(event.itemLocale);
      const description = textOf(event.eventDescLocale);
      const help = textOf(listed?.helpDescLocale ?? event.eventDescLocale);
      return {
        code: event.code,
        name: name.english,
        koreanName: name.korean,
        item: item.english,
        koreanItem: item.korean,
        description: description.english,
        koreanDescription: description.korean,
        help: help.english,
        koreanHelp: help.korean,
        itemPicture: pathOf(event.eventItemImage),
        background: pathOf(event.eventBgImage),
        banner: listed === undefined ? null : pathOf(listed.eventImageMain),
        normalPrice: event.openItemValue1,
        normalContents: ORIGINAL_BOXES.normal.contents,
        premiumPrice: event.openItemValue2,
        premiumDiamonds: event.openItemValue3,
        premiumHours: event.openItemCooltime2,
        premiumPerDay: event.openItemMaxcount,
        premiumContents: ORIGINAL_BOXES.premium.contents,
      };
    }),
  );
});

export const collecting = {
  name: "collecting events",
  tables: [collectingEvents],
  addOriginals,
} satisfies ContentKind;

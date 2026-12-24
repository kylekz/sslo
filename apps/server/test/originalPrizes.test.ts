import { assert, describe, it, layer } from "@effect/vitest";
import { GRADE_LETTERS } from "@sslo/content/catalog";
import type { CardPool, Prize } from "@sslo/content/prizes";
import { SELECTORS } from "@sslo/content/selectors";
import { DateTime, Effect, Ref, Schema } from "effect";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CONCERT_BOXES } from "../src/cards/odds.ts";
import { type Card, Catalog } from "../src/catalog/Catalog.ts";
import {
  prizeByIcon,
  prizeByName,
  prizeOfEventMission,
  prizeOfPass,
} from "../src/economy/originalPrizes.ts";
import { Rewards } from "../src/economy/Rewards.ts";
import { describeGift } from "../src/economy/rewardView.ts";
import { CurrentPlayer, type Invoke } from "../src/game/GameCall.ts";
import { Pushes } from "../src/game/Pushes.ts";
import { type Deed, Deeds } from "../src/missions/deeds.ts";
import { getPlayer, hasGameFiles, newPlayer, RetailApp, setPlayer } from "./TestApp.ts";

const TABLES = join(import.meta.dirname, "../../../content/dump/tables");

const read = <A, I>(name: string, row: Schema.Codec<A, I>): ReadonlyArray<A> =>
  hasGameFiles
    ? Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Array(row)))(
        readFileSync(join(TABLES, `${name}.json`), "utf8"),
      )
    : [];

const texts = new Map(
  read(
    "LocaleData",
    Schema.Struct({
      code: Schema.Int,
      enUS: Schema.NullOr(Schema.String),
      koKR: Schema.NullOr(Schema.String),
    }),
  ).map(({ code, enUS, koKR }) => [code, { english: enUS ?? "", korean: koKR ?? "" }]),
);
const textOf = (code: number) => texts.get(code) ?? { english: "", korean: "" };

/** Rows without a value are not missions. */
const missions = read(
  "EventMissionData",
  Schema.Struct({
    code: Schema.Int,
    item: Schema.Int,
    itemName: Schema.Int,
    rewardQuantity: Schema.Int,
    value: Schema.Int,
  }),
).filter(({ value }) => value > 0);

const passPrizes = [
  ...read(
    "FreePassRewardData",
    Schema.Struct({
      starPassID: Schema.Int,
      freePassItemIcon: Schema.NullOr(Schema.Int),
      freePassRewardQuantity: Schema.NullOr(Schema.Int),
    }),
  ).map(({ starPassID, freePassItemIcon, freePassRewardQuantity }) => ({
    pass: starPassID,
    icon: freePassItemIcon,
    quantity: freePassRewardQuantity,
  })),
  ...read(
    "PremiumPassRewardData",
    Schema.Struct({
      starPassID: Schema.Int,
      premiumPassItemIcon: Schema.NullOr(Schema.Int),
      premiumPassQuantity: Schema.NullOr(Schema.Int),
    }),
  ).map(({ starPassID, premiumPassItemIcon, premiumPassQuantity }) => ({
    pass: starPassID,
    icon: premiumPassItemIcon,
    quantity: premiumPassQuantity,
  })),
  // A tier can have nothing on its free side
].flatMap(({ pass, icon, quantity }) =>
  icon === null || quantity === null ? [] : [prizeOfPass(pass, icon, quantity)],
);

const Columns = Schema.Record(Schema.String, Schema.Json);
const isNumber = Schema.is(Schema.Int);
/** Tables with a reward in each of several columns, such as rewardIcon1 and rewardQuantity1. */
const numbered = (name: string, what: string, amount: string, length: number) =>
  read(name, Columns).flatMap((row) =>
    Array.from({ length }, (_, index) => index + 1).flatMap((column) => {
      const code = row[`${what}${column}`];
      const quantity = row[`${amount}${column}`];
      return isNumber(code) && isNumber(quantity) ? [{ code, quantity }] : [];
    }),
  );
const eventDays = numbered("EventAttendanceData", "rewardIcon", "rewardQuantity", 5);
const calendarDays = numbered("AttendanceData", "icon", "quantity", 8);
const comebackDays = numbered("ComebackAttendanceData", "localeName", "quantity", 7);

const missionPrizes = missions.map((mission) => ({ mission, prize: prizeOfEventMission(mission) }));
const everyPrize = [
  ...missionPrizes.map(({ prize }) => prize),
  ...passPrizes,
  ...[...eventDays, ...calendarDays].map(({ code, quantity }) => prizeByIcon(code, quantity)),
  ...comebackDays.map(({ code, quantity }) => prizeByName(code, quantity)),
];

const NamedRow = Schema.Struct({ code: Schema.Int, localeName: Schema.Int });
const nameIn = (rows: ReadonlyArray<typeof NamedRow.Type>, code: number) =>
  textOf(rows.find((row) => row.code === code)?.localeName ?? 0).english.trim();
const themeRows = read("ThemeData", NamedRow);
const groupRows = read("GroupData", NamedRow);
/** The first row of an artist, which is the one in [+ +]. */
const memberRows = read("ArtistData", NamedRow);

const BOX_NAMES = new Map<unknown, string>([
  [CONCERT_BOXES.ticket, "Concert Ticket"],
  [CONCERT_BOXES.goods, "Concert Goods"],
  [CONCERT_BOXES.lightStick, "Concert Light Stick"],
  [CONCERT_BOXES.gift, "Concert Gift"],
  [CONCERT_BOXES.cd, "Concert CD"],
]);

const PACK_NAMES = { normal: "Card Pack", premium: "Premium Pack", prism: "Prism Pack" };

const poolName = (pool: CardPool): string => {
  switch (pool.kind) {
    case "regular":
      return "";
    case "limited":
      return "Limited Theme ";
    case "theme":
      return `${nameIn(themeRows, pool.theme)} `;
    case "group":
      return `${nameIn(groupRows, pool.group)} `;
    case "artist":
      return `${nameIn(memberRows, 1000 + pool.artist)} `;
  }
};

/** What the event page would call a prize. */
const nameOf = (prize: Prize): string => {
  switch (prize.kind) {
    case "currency":
      return prize.currency === "diamond" ? "Diamonds" : "RP";
    case "single_cards":
      return `${poolName(prize.pool)}${GRADE_LETTERS[prize.grade]} Grade Card`;
    case "pack":
      return `${poolName(prize.pool)}${PACK_NAMES[prize.pack]}`;
    case "power_ups":
      return `${prize.percent}% Power Up Card`;
    case "box":
      return BOX_NAMES.get(prize.options) ?? "an unknown box";
    default:
      return prize.kind;
  }
};

/** The names have different quotes, line breaks and spellings, such as "R Grade CRrd" and "HaSeul B Card". */
const tidy = (name: string): string =>
  name
    .replaceAll(/\s+/g, " ")
    .replaceAll(/^'|'(?= )/g, "")
    .replaceAll("CRrd", "Card")
    .replaceAll("CBrd", "Card")
    .replaceAll(/\b([A-Z]) Card$/g, "$1 Grade Card")
    .replace("Prism ", "")
    .trim();

/** The number and the picture are of a card pack, and the same place in similar events has one too. */
const MISNAMED_PACK = 1373;

describe.skipIf(!hasGameFiles)("The original rewards", () => {
  it("are all known", () => {
    assert.strictEqual(missions.length, 2546);
    assert.isAbove(passPrizes.length, 800);
    assert.isAbove(eventDays.length, 20);
    assert.isAbove(calendarDays.length, 1000);
    assert.strictEqual(comebackDays.length, 7);
  });

  it("are what the name of each event mission says", () => {
    const wrong = missionPrizes.flatMap(({ mission, prize }) => {
      if (prize.kind === "background" || prize.kind === "profile_set") return [];
      const { english, korean } = textOf(mission.itemName);
      const isPrism = prize.kind === "single_cards" && prize.isPrism;
      const isRight =
        tidy(english) === tidy(nameOf(prize)) &&
        (prize.kind !== "single_cards" || korean.includes("프리즘") === isPrism);
      return isRight || mission.code === MISNAMED_PACK
        ? []
        : [`${mission.code}: ${tidy(english)} is not ${tidy(nameOf(prize))}`];
    });
    assert.deepStrictEqual(wrong, []);
  });

  it("have the wallpaper and the pictures that the names say", () => {
    const wallpapers = new Map(
      read(
        "LobbyBgStoreData",
        Schema.Struct({ lobbyBgID: Schema.Int, analyticsData: Schema.String }),
      ).map(({ lobbyBgID, analyticsData }) => [lobbyBgID, analyticsData]),
    );
    const pictures = Map.groupBy(
      read("ProfileData", Schema.Struct({ eventType: Schema.Int, analyticsData: Schema.String })),
      ({ eventType }) => eventType,
    );
    const plain = (name: string) => name.replaceAll(/[\s’']/g, "").toLowerCase();
    let count = 0;
    for (const { mission, prize } of missionPrizes) {
      const { english } = textOf(mission.itemName);
      if (prize.kind === "background") {
        const [, title = "no title"] = /'(.+)'/.exec(english) ?? [];
        assert.include(plain(wallpapers.get(prize.code) ?? ""), plain(title));
        count += 1;
      }
      if (prize.kind === "profile_set") {
        const [picture] = pictures.get(prize.code) ?? [];
        const member = plain(english.replace(/Profile Set/, ""));
        assert.include(plain(picture?.analyticsData ?? ""), member);
        count += 1;
      }
    }
    assert.strictEqual(count, 65 + 11);
  });

  it("have choices whose texts are about the same cards", () => {
    const rows = read(
      "EventSelectCardData",
      Schema.Struct({
        code: Schema.Int,
        name: Schema.Int,
        description: Schema.NullOr(Schema.Int),
        cardType: Schema.Int,
      }),
    );
    for (const [code, selector] of SELECTORS) {
      const row = rows.find((found) => found.code === code);
      assert.deepInclude(row, { name: selector.name, description: selector.description });
      // 0 shows all cards, and 2 only prism cards
      assert.strictEqual(row?.cardType, selector.isPrism ? 2 : 0);
      const name = `Limited Theme ${selector.isPrism ? "Prism " : ""}${GRADE_LETTERS[selector.grade]} Grade Card Selector`;
      assert.strictEqual(textOf(selector.name).english, name);
    }
  });

  it("are only points in the missions of star passes", () => {
    const names = read("PassMissionData", Schema.Struct({ itemName: Schema.Int })).map(
      ({ itemName }) => textOf(itemName).english,
    );
    assert.deepStrictEqual([...new Set(names)], ["Tier Point"]);
  });
});

const artistOf = (member: number) => nameIn(memberRows, member);

/** Whether a card is one that the pool should have, going by the names in the game's tables. */
const isFrom = (card: Card, pool: CardPool): boolean => {
  switch (pool.kind) {
    case "regular":
      return card.percentage > 0;
    case "limited":
      return card.percentage === 0;
    case "group":
      return card.percentage > 0 && card.groupID === pool.group;
    case "artist":
      return card.percentage > 0 && artistOf(card.artistID) === artistOf(1000 + pool.artist);
    case "theme":
      return (
        card.theme === pool.theme &&
        (pool.artist === null || artistOf(card.artistID) === artistOf(1000 + pool.artist))
      );
  }
};

const CardViews = Schema.Array(Schema.Struct({ cardID: Schema.Int, isPrism: Schema.Boolean }));

describe.skipIf(!hasGameFiles)("With the original game", () => {
  layer(RetailApp)((it) => {
    it.effect(
      "the server can give every reward",
      () =>
        Effect.gen(function* () {
          const { cards } = yield* Catalog;
          const rewards = yield* Rewards;
          const { id } = yield* newPlayer("HeeJin");
          yield* setPlayer(id, { cardSlotsBought: 100_000 });
          const player = yield* getPlayer(id);
          const loggedInAt = DateTime.toDateUtc(yield* DateTime.now);
          const distinct = new Map(everyPrize.map((prize) => [JSON.stringify(prize), prize]));
          assert.isAbove(distinct.size, 250);

          const giveOne = Effect.fnUntraced(function* (prize: Prize, name: string) {
            const [view, ...others] = yield* rewards
              .give(player, "test", [prize], "test")
              .pipe(
                Effect.provideService(CurrentPlayer, { id, loggedInAt }),
                Effect.provideServiceEffect(Pushes, Ref.make<ReadonlyArray<Invoke>>([])),
                Effect.provideServiceEffect(Deeds, Ref.make<ReadonlyArray<Deed>>([])),
              );
            assert.deepStrictEqual(others, [], name);
            assert.isAbove(view?.quantity ?? 0, 0, name);
            // A box turns into something else, and a set has as many pictures as there are members
            if (prize.kind === "box" || prize.kind === "profile_set") return;
            const { item, quantity } = describeGift(prize);
            assert.deepInclude(view, { item, quantity }, name);
            if (prize.kind !== "single_cards" && prize.kind !== "pack") return;

            const isPrism = prize.kind === "pack" ? prize.pack === "prism" : prize.isPrism;
            for (const drawn of yield* Schema.decodeUnknownEffect(CardViews)(view?.context)) {
              const card = cards.get(drawn.cardID);
              assert.isTrue(card !== undefined && isFrom(card, prize.pool), name);
              if (isPrism) assert.isTrue(drawn.isPrism, name);
            }
          });
          yield* Effect.forEach(distinct, ([name, prize]) => giveOne(prize, name));
        }),
      60_000,
    );
  });
});

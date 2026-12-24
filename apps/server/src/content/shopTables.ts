import type { Release } from "@sslo/content/catalog";
import type { ProductKey } from "@sslo/content/GameContent";
import { type PackOffer, packOffers, passOffers } from "@sslo/content/offers";
import { bundleColumns, openBundles } from "./bundleTables.ts";
import type { Revision } from "./LiveContent.ts";
import { passOfferColumns } from "./passTables.ts";
import { type AddressOf, type Edit, NEVER, type Row, type Table, textCode } from "./tables.ts";

const PRODUCT_TABLES = {
  cds: { kind: "card_pack", priceColumn: "price" },
  hps: { kind: "headphones", priceColumn: "price" },
  rps: { kind: "rhythm_points", priceColumn: "price" },
  dcs: { kind: "special", priceColumn: "price1" },
} as const satisfies Partial<Record<Table, { kind: ProductKey["kind"]; priceColumn: string }>>;

/** The tab "Group Limited Theme Package". */
const LIMITED_TAB = 101;

const PLAIN_DESCRIPTION = 1;

/** Old offers whose other columns fit any theme. Their pictures and texts do not. */
const EXAMPLE_OFFERS = { ten: 1828, one: 1829 };

/** What the shop says about packs without an old offer. */
export const offerTexts = ({ id, themes }: Release): ReadonlyArray<readonly [number, string]> => {
  const chance = `Chance for Limited Theme\n'${themes.map(({ name }) => name).join(", ")}'!`;
  return [
    [textCode("theme", id, 1), `${chance}\n2x Chance for Prism!`],
    [textCode("theme", id, 2), chance],
  ];
};

/** Columns of offers that belong to things which no longer exist: a prize for points, and offers in a row. */
const NO_EXTRAS = { pointReward: null, getPoint: null, linkData: null };

/** Changes the shop: limited packs, star passes and bundles on their days, and products with other prices or none. */
export const shopEdits = (
  revision: Revision,
  addressOf: AddressOf,
  hasPicture: (url: string) => boolean,
): ReadonlyArray<Edit> => {
  const { content, catalog, publishedAt } = revision;
  /** What a release without an old offer shows: pictures from the panel, and a text with its name. */
  const newLook = (size: PackOffer["size"], release: Release) => {
    const isTen = size === 10;
    const text = textCode("theme", release.id, isTen ? 1 : 2);
    const picture = isTen ? release.tenPicture : release.onePicture;
    return {
      descriptionImage: null,
      productDescription: text,
      description: text,
      productImage: picture && addressOf(picture),
      productBgImage: release.backdrop && addressOf(release.backdrop),
    };
  };

  /** Copies the offer that once sold the same cards, or any other one with a new look. */
  const offerRow = (offer: PackOffer, release: Release, template: Row): Row => {
    const { descriptionImage, ...look } =
      release.tenOffer === null ? newLook(offer.size, release) : template;
    const row = {
      ...template,
      ...look,
      code: offer.code,
      storeMenuID: LIMITED_TAB,
      orderIndex: offer.code,
      price: offer.price,
      buyCount: offer.perDay ?? 0,
      onedaySell: offer.perDay !== null,
      sellStartAt: offer.startsAt,
      sellEndAt: offer.endsAt,
      ...NO_EXTRAS,
    };
    return descriptionImage && hasPicture(descriptionImage)
      ? row
      : { ...row, descriptionType: PLAIN_DESCRIPTION, descriptionImage: null };
  };

  const offers: Edit = {
    table: "rcs",
    edit: (rows) => {
      const templates = new Map(rows.map((row) => [row.code, row]));
      const added = packOffers(content)
        .filter((offer) => offer.endsAt > publishedAt)
        .flatMap((offer) => {
          const release = catalog.releases.find(({ id }) => id === offer.theme.release);
          const isTen = offer.size === 10;
          const own = isTen ? release?.tenOffer : release?.oneOffer;
          const template = templates.get(own ?? EXAMPLE_OFFERS[isTen ? "ten" : "one"]);
          return release === undefined || template === undefined
            ? []
            : [offerRow(offer, release, template)];
        });
      const example = templates.get(EXAMPLE_OFFERS.one);
      /** Offers for something else than cards look like one for a single card. */
      const plainOffers = [
        ...passOffers({ content, catalog })
          .filter(({ endsAt }) => endsAt > publishedAt)
          .map((offer) => passOfferColumns(offer, { addressOf })),
        ...openBundles(revision).map((bundle) => bundleColumns(bundle, addressOf)),
      ];
      const plain = { descriptionType: PLAIN_DESCRIPTION, descriptionImage: null };
      return [
        ...rows,
        ...added,
        ...plainOffers.flatMap((columns) =>
          example === undefined ? [] : [{ ...example, ...NO_EXTRAS, ...plain, ...columns }],
        ),
      ];
    },
  };

  const products = (["cds", "hps", "rps", "dcs"] as const).map((table): Edit => {
    const { kind, priceColumn } = PRODUCT_TABLES[table];
    const terms = new Map(
      content.products.filter((product) => product.kind === kind).map((row) => [row.code, row]),
    );
    const edit = (row: Row): Row => {
      const product = terms.get(row.code);
      return product === undefined
        ? row
        : {
            ...row,
            [priceColumn]: product.price,
            sellStartAt: product.isOnSale ? null : NEVER,
            sellEndAt: null,
          };
    };
    return { table, edit: (rows) => rows.map(edit) };
  });
  return [offers, ...products];
};

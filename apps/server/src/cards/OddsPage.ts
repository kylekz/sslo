import { catalogNames, percentOf, totalWeight } from "@sslo/content/boxes";
import { GRADE_LETTERS } from "@sslo/content/catalog";
import type { CollectingEvent } from "@sslo/content/events";
import {
  type BoxOption,
  describePrize,
  type PackKind,
  type PrizeNames,
} from "@sslo/content/prizes";
import { DateTime, Effect } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";
import { LiveContent, type Revision } from "../content/LiveContent.ts";
import { collectingAt } from "../events/Collecting.ts";
import { htmlPage } from "../http/page.ts";
import { CONCERT_BOXES, guaranteedGrade, limitedPrismPercent, PACK_ODDS } from "./odds.ts";

const PACKS: ReadonlyArray<{ readonly kind: PackKind; readonly title: string }> = [
  { kind: "normal", title: "Card packs" },
  { kind: "premium", title: "Premium packs" },
  { kind: "prism", title: "Prism packs" },
];

const section = ({ kind, title }: (typeof PACKS)[number]): string => {
  const { grades, prismPercent } = PACK_ODDS[kind];
  const promises = [5, 10, 30].flatMap((size) => {
    const grade = guaranteedGrade(kind, size);
    return grade === undefined ? [] : [`${size} cards: at least one ${GRADE_LETTERS[grade]}`];
  });
  return `<h2>${title}</h2>
<table>
${grades.map(({ grade, weight }) => `<tr><th scope="row">Grade ${GRADE_LETTERS[grade]}</th><td>${weight}%</td></tr>`).join("\n")}
<tr><th scope="row">Prism</th><td>${prismPercent}%</td></tr>
</table>
${promises.length === 0 ? "" : `<p>${promises.join("<br>")}</p>`}`;
};

type Box = { readonly title: string; readonly options: ReadonlyArray<BoxOption> };

const CONCERT: ReadonlyArray<Box> = [
  { title: "Concert Ticket", options: CONCERT_BOXES.ticket },
  { title: "Concert Goods", options: CONCERT_BOXES.goods },
  { title: "Concert Light Stick", options: CONCERT_BOXES.lightStick },
  { title: "Concert Gift", options: CONCERT_BOXES.gift },
  { title: "Concert CD", options: CONCERT_BOXES.cd },
];

const boxSection = ({ title, options }: Box, names: PrizeNames): string => {
  const total = totalWeight(options);
  const rows = options.map(
    ({ weight, prize }) =>
      `<tr><th scope="row">${describePrize(prize, names)}</th><td>${percentOf(weight, total)}%</td></tr>`,
  );
  return `<h2>${title}</h2>
<table>
${rows.join("\n")}
</table>`;
};

const eventSection = (
  { name: { english: name }, normalBox, premiumBox }: CollectingEvent,
  names: PrizeNames,
): string => `${boxSection({ title: `${name}: normal box`, options: normalBox.contents }, names)}
${boxSection({ title: `${name}: premium box`, options: premiumBox.contents }, names)}`;

/** Opened by the "Drop Rate" button in the shop. It is built from the odds the server uses, so the two always agree. */
const page = ({ content, catalog }: Pick<Revision, "content" | "catalog">, now: number) => {
  const names = catalogNames(catalog);
  const running = collectingAt({ content, catalog }, now);
  const { themePercent } = content.featuredPacks;
  return htmlPage(
    "Drop rates",
    `<p>Each card is drawn on its own. All cards of the same kind are equally likely.</p>
${PACKS.map(section).join("\n")}
<h2>Limited premium packs</h2>
<table>
<tr><th scope="row">Card of the limited theme</th><td>${themePercent}%</td></tr>
<tr><th scope="row">Prism, in packs of 10</th><td>${limitedPrismPercent(10)}%</td></tr>
<tr><th scope="row">Prism, single cards</th><td>${limitedPrismPercent(1)}%</td></tr>
</table>
<p>Grades are the same as in premium packs.<br>10 cards: at least one S and one card of the limited theme</p>
<h2>LE Packs</h2>
<p>Packs from events and gifts. Every card is from a limited theme, and each limited theme that has been on sale can appear. Grades and prism cards are the same as in premium packs, or in prism packs for Prism LE Packs.</p>
${running === undefined ? "" : eventSection(running.event, names)}
${CONCERT.map((box) => boxSection(box, names)).join("\n")}`,
  );
};

export const OddsRoute = HttpRouter.add(
  "GET",
  "/odds",
  Effect.gen(function* () {
    const { epochMilliseconds } = yield* DateTime.now;
    return HttpServerResponse.html(page(yield* (yield* LiveContent).current, epochMilliseconds));
  }),
);

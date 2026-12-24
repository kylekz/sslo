import { GRADE_LETTERS } from "@sslo/content/catalog";
import {
  type BoxOption,
  describePrize,
  type PackKind,
  type PrizeNames,
} from "@sslo/content/prizes";
import { Effect } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";
import { LiveContent } from "../content/LiveContent.ts";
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

const BOXES: ReadonlyArray<{
  readonly title: string;
  readonly options: ReadonlyArray<BoxOption>;
}> = [
  { title: "Concert Ticket", options: CONCERT_BOXES.ticket },
  { title: "Concert Goods", options: CONCERT_BOXES.goods },
  { title: "Concert Light Stick", options: CONCERT_BOXES.lightStick },
  { title: "Concert Gift", options: CONCERT_BOXES.gift },
  { title: "Concert CD", options: CONCERT_BOXES.cd },
];

/** Nothing in these boxes is about a certain theme, album or artist. */
const NO_NAMES: PrizeNames = {
  theme: String,
  group: String,
  artist: String,
  background: String,
  profileSet: String,
};

const boxSection = ({ title, options }: (typeof BOXES)[number]): string => {
  const total = options.reduce((sum, { weight }) => sum + weight, 0);
  const rows = options.map(
    ({ weight, prize }) =>
      `<tr><th scope="row">${describePrize(prize, NO_NAMES)}</th><td>${(weight / total) * 100}%</td></tr>`,
  );
  return `<h2>${title}</h2>
<table>
${rows.join("\n")}
</table>`;
};

/** Opened by the "Drop Rate" button in the shop. It is built from the odds the server uses, so the two always agree. */
const page = (themePercent: number) =>
  htmlPage(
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
${BOXES.map(boxSection).join("\n")}`,
  );

export const OddsRoute = HttpRouter.add(
  "GET",
  "/odds",
  Effect.gen(function* () {
    const { content } = yield* (yield* LiveContent).current;
    return HttpServerResponse.html(page(content.featuredPacks.themePercent));
  }),
);

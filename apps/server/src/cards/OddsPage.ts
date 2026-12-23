import { Effect } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";
import { LiveContent } from "../content/LiveContent.ts";
import { PAGE_STYLE } from "../http/page.ts";
import { guaranteedGrade, limitedPrismPercent, PACK_ODDS, type PackKind } from "./odds.ts";

const LETTERS = ["C", "B", "A", "S", "R"];

const PACKS: ReadonlyArray<{ readonly kind: PackKind; readonly title: string }> = [
  { kind: "normal", title: "Card packs" },
  { kind: "premium", title: "Premium packs" },
  { kind: "prism", title: "Prism packs" },
];

const section = ({ kind, title }: (typeof PACKS)[number]): string => {
  const { grades, prismPercent } = PACK_ODDS[kind];
  const promises = [5, 10, 30].flatMap((size) => {
    const grade = guaranteedGrade(kind, size);
    return grade === undefined ? [] : [`${size} cards: at least one ${LETTERS[grade]}`];
  });
  return `<h2>${title}</h2>
<table>
${grades.map(({ grade, weight }) => `<tr><th scope="row">Grade ${LETTERS[grade]}</th><td>${weight}%</td></tr>`).join("\n")}
<tr><th scope="row">Prism</th><td>${prismPercent}%</td></tr>
</table>
${promises.length === 0 ? "" : `<p>${promises.join("<br>")}</p>`}`;
};

/** Opened by the "Drop Rate" button in the shop. It is built from the odds the server uses, so the two always agree. */
const page = (themePercent: number) => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Drop rates</title>
${PAGE_STYLE}
<h1>Drop rates</h1>
<p>Each card is drawn on its own. All cards of the same kind are equally likely.</p>
${PACKS.map(section).join("\n")}
<h2>Limited premium packs</h2>
<table>
<tr><th scope="row">Card of the limited theme</th><td>${themePercent}%</td></tr>
<tr><th scope="row">Prism, in packs of 10</th><td>${limitedPrismPercent(10)}%</td></tr>
<tr><th scope="row">Prism, single cards</th><td>${limitedPrismPercent(1)}%</td></tr>
</table>
<p>Grades are the same as in premium packs.<br>10 cards: at least one S and one card of the limited theme</p>
</html>`;

export const OddsRoute = HttpRouter.add(
  "GET",
  "/odds",
  Effect.gen(function* () {
    const { content } = yield* (yield* LiveContent).current;
    return HttpServerResponse.html(page(content.featuredPacks.themePercent));
  }),
);

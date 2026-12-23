import { HttpRouter, HttpServerResponse } from "effect/http";
import { PAGE_STYLE } from "../http/page.ts";
import { guaranteedGrade, PACK_ODDS, type PackKind } from "./odds.ts";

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
const page = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Drop rates</title>
${PAGE_STYLE}
<h1>Drop rates</h1>
<p>Each card is drawn on its own. All cards of the same kind are equally likely.</p>
${PACKS.map(section).join("\n")}
</html>`;

export const OddsRoute = HttpRouter.add("GET", "/odds", HttpServerResponse.html(page));

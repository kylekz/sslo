import { resolve } from "node:path";
import { z } from "zod";

const ROOT = resolve(import.meta.dir, "../../..");

async function readJson(name: string): Promise<unknown> {
  return Bun.file(`${ROOT}/work/cdn/${name}`).json();
}

/** Lists every data table and where to download it. Written by the toolkit's assets command. */
export const assetContext = z
  .object({ version: z.number(), context: z.record(z.string(), z.object({ file: z.string(), version: z.number() })) })
  .parse(await readJson("context.json"));

/** Card code to the deck slot it fills. Cards with the same slot replace each other. */
export const cardSlots = z.record(z.string(), z.string()).parse(await readJson("cards.json"));

/** CDN path to a file in this repository. The game's own cache names hide which file is which. */
const index = z.record(z.string(), z.string()).parse(await readJson("index.json"));

export function cdnFile(path: string): Response {
  const file = index[decodeURI(path)];
  if (file === undefined) {
    console.warn("not on the CDN:", path);
    return new Response(null, { status: 404 });
  }
  return new Response(Bun.file(`${ROOT}/${file}`));
}

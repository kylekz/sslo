import { resolve } from "node:path";
import { z } from "zod";

const ROOT = resolve(import.meta.dir, "../..");

/** Original CDN path to a file in this repository. The game's own cache names hide which file is which. */
const index = z.record(z.string(), z.string()).parse(await Bun.file(`${ROOT}/work/cdn/index.json`).json());

export function cdnFile(path: string): Response {
  const file = index[decodeURI(path)];
  if (file === undefined) {
    console.warn("not on the CDN:", path);
    return new Response(null, { status: 404 });
  }
  return new Response(Bun.file(`${ROOT}/${file}`));
}

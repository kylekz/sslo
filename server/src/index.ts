import { cdnFile } from "./assets";
import { decrypt } from "./cipher";
import { config } from "./config";
import { handle } from "./handlers";
import { manifest } from "./manifest";
import { gameRequest } from "./protocol";

async function gameCall(request: Request): Promise<Response> {
  const body = await request.text();
  const iv = request.headers.get("X-SuperStar-AES-IV");
  const call = gameRequest.parse(JSON.parse(iv === null ? body : decrypt(config.aesKey, iv, body)));
  const response = handle(call);
  // Account calls carry the player's credentials
  const details = call.class === "Account" ? [response.code] : [call.params, "->", JSON.stringify(response).slice(0, 400)];
  console.log(`${call.class}.${call.method}`, ...details);
  return Response.json(response);
}

const server = Bun.serve({
  port: config.port,
  hostname: "127.0.0.1",
  async fetch(request) {
    const { pathname } = new URL(request.url);
    const version = pathname.match(/\/manifest\/([\d.]+)\.txt$/)?.[1];
    if (version !== undefined) {
      console.log("manifest", pathname);
      return Response.json(manifest(version));
    }
    if (request.method === "POST" && pathname === "/api") return gameCall(request);
    // Patched addresses are padded with underscores to keep their original length
    if (/^\/queue_*\//.test(pathname)) return Response.json({ id: 1, wait_milliseconds: 0, count: 0 });
    const asset = pathname.match(/^\/cdn_*(\/.+)$/)?.[1];
    if (asset !== undefined) return cdnFile(asset);
    console.log("unhandled", request.method, request.url);
    return new Response(null, { status: 404 });
  },
});

console.log(`listening on ${server.url}, reached by the game at ${config.publicUrl}`);

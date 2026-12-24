/**
 * The production server: `bun run build`, then `bun run start`. It serves the built files, adds security headers and
 * hands everything else to TanStack Start. Settings: PORT (3100), HOST (127.0.0.1), DATABASE_URL, ADMIN_URL
 * and TRUSTED_PROXIES.
 */
import { join } from "node:path";

const CLIENT = join(import.meta.dir, "dist/client");
const YEAR = 31_536_000;

type Handler = { readonly fetch: (request: Request) => Response | Promise<Response> };

/** Only the page's own files may run, plus the inline scripts that carry this answer's nonce. */
const securityHeaders = (nonce?: string) => ({
  "content-security-policy": [
    "default-src 'none'",
    `script-src 'self'${nonce === undefined ? "" : ` 'nonce-${nonce}'`}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join("; "),
  "strict-transport-security": `max-age=${YEAR}`,
  // Without HTTPS, the check for forged requests in start.ts has only this to go by
  "referrer-policy": "same-origin",
  "x-content-type-options": "nosniff",
});

const files: Record<string, Response> = {};
for await (const path of new Bun.Glob("**/*").scan(CLIENT)) {
  // Vite puts a hash of the content into the names below assets
  const cache = path.startsWith("assets/") ? `public, max-age=${YEAR}, immutable` : "no-cache";
  files[`/${path}`] = new Response(Bun.file(join(CLIENT, path)), {
    headers: { ...securityHeaders(), "cache-control": cache },
  });
}

const entry = join(import.meta.dir, "dist/server/server.js");
// SAFETY: TanStack Start's build always has a fetch handler as its default export
const { default: handler } = (await import(entry)) as { default: Handler };

const server = Bun.serve({
  hostname: process.env.HOST ?? "127.0.0.1",
  port: process.env.PORT ?? 3100,
  idleTimeout: 60,
  // A song with its preview and beatmaps
  maxRequestBodySize: 8 * 1024 * 1024,
  routes: files,
  fetch: async (request, server) => {
    const nonce = crypto.randomUUID();
    const headers = new Headers(request.headers);
    // Always overwritten, so a browser cannot make either of them up
    headers.set("x-csp-nonce", nonce);
    headers.set("x-client-address", server.requestIP(request)?.address ?? "");
    const response = await handler.fetch(new Request(request, { headers }));

    const answer = new Response(response.body, response);
    for (const [name, value] of Object.entries(securityHeaders(nonce))) {
      answer.headers.set(name, value);
    }
    if (!answer.headers.has("cache-control")) answer.headers.set("cache-control", "no-store");
    return answer;
  },
  error: (error) => {
    console.error(error);
    return new Response("Something went wrong.", { status: 500, headers: securityHeaders() });
  },
});

console.log(`Listening on ${server.url.href}`);

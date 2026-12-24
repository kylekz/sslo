import { sessionMiddleware } from "@/lib/server/middlewares";
import { run } from "@/lib/server/runtime.server";
import { SongLibrary } from "@/lib/server/songLibrary.server";
import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";

/** Audio and charts for admins, by their path in the game, like the pictures next to this. */
export const Route = createFileRoute("/recordings/$")({
  server: {
    middleware: [sessionMiddleware],
    handlers: {
      GET: async ({ params, context }) => {
        if ((await context.getAdmin()) === null) return new Response(null, { status: 403 });
        const path = `/${params._splat}`;
        // The library reads any file of the game, and this address is only for these two kinds
        const file = /\.(?:ogg|seq)$/.test(path)
          ? await run(Effect.flatMap(SongLibrary, (library) => library.readFile(path)))
          : undefined;
        if (file === undefined) return new Response(null, { status: 404 });
        return new Response(new Blob([new Uint8Array(file)]), {
          headers: {
            "content-type": path.endsWith(".ogg") ? "audio/ogg" : "application/octet-stream",
            "cache-control": "private, max-age=604800",
          },
        });
      },
    },
  },
});

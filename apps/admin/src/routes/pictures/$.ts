import { sessionMiddleware } from "@/lib/server/middlewares";
import { Pictures } from "@/lib/server/pictures.server";
import { run } from "@/lib/server/runtime.server";
import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";

/** Pictures for admins, by their path in the game. Some belong to the game, so nobody else gets them from here. */
export const Route = createFileRoute("/pictures/$")({
  server: {
    middleware: [sessionMiddleware],
    handlers: {
      GET: async ({ params, context }) => {
        if ((await context.getAdmin()) === null) return new Response(null, { status: 403 });
        const picture = await run(
          Effect.flatMap(Pictures, (pictures) => pictures.read(`/${params._splat}`)),
        );
        if (picture === undefined) return new Response(null, { status: 404 });
        return new Response(picture, {
          // The game's files never change, and an uploaded picture has its content in its name
          headers: { "content-type": "image/png", "cache-control": "private, max-age=604800" },
        });
      },
    },
  },
});

import { sessionMiddleware } from "@/lib/server/middlewares";
import { run } from "@/lib/server/runtime.server";
import { ThemeLibrary } from "@/lib/server/themeLibrary.server";
import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";

/** Card pictures for admins. They belong to the game, so nobody else gets them from here. */
export const Route = createFileRoute("/pictures/$card")({
  server: {
    middleware: [sessionMiddleware],
    handlers: {
      GET: async ({ params, context }) => {
        if ((await context.getAdmin()) === null) return new Response(null, { status: 403 });
        const code = Number(params.card);
        const picture = Number.isInteger(code)
          ? await run(Effect.flatMap(ThemeLibrary, (library) => library.cardPicture(code)))
          : undefined;
        if (picture === undefined) return new Response(null, { status: 404 });
        return new Response(picture, {
          headers: { "content-type": "image/png", "cache-control": "private, max-age=86400" },
        });
      },
    },
  },
});

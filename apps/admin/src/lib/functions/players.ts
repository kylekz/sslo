import { ActivityLog } from "@/lib/server/activityLog.server";
import { gameText, runFind } from "@/lib/server/forms.server";
import { Gifts } from "@/lib/server/gifts.server";
import { adminMiddleware } from "@/lib/server/middlewares";
import { PlayerDirectory } from "@/lib/server/playerDirectory.server";
import { run } from "@/lib/server/runtime.server";
import { GiftItems } from "@sslo/content/adminActions";
import { createServerFn } from "@tanstack/react-start";
import { Effect, Schema } from "effect";

const PlayerId = Schema.Int.check(Schema.isInt32());

export const $searchPlayers = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(Schema.Struct({ text: Schema.String.check(Schema.isMaxLength(64)) })),
  )
  .handler(({ data }) =>
    run(Effect.flatMap(PlayerDirectory, (directory) => directory.search(data.text.trim()))),
  );

export const $fetchPlayer = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Schema.Struct({ id: PlayerId })))
  .handler(({ data }) =>
    runFind(Effect.flatMap(PlayerDirectory, (directory) => directory.find(data.id))),
  );

export const $fetchBalanceHistory = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.Struct({ playerId: PlayerId, before: Schema.optional(Schema.Int) }),
    ),
  )
  .handler(({ data }) =>
    run(
      Effect.flatMap(PlayerDirectory, (directory) => directory.history(data.playerId, data.before)),
    ),
  );

/**
 * The game reads Locale@ as the number of one of its own texts, and a brace as JSON with a picture and a link. A link
 * can open screens that our server does not know, which restarts the game.
 */
const mailText = (maximum: number) =>
  gameText(maximum).check(Schema.isNonEmpty(), Schema.isPattern(/^(?!Locale@|\{)/));

const GiftRequest = Schema.Struct({
  id: Schema.String.check(Schema.isUUID()),
  items: GiftItems.check(
    Schema.makeFilter(
      ({ prizes = [], ...amounts }) =>
        prizes.length > 0 || Object.values(amounts).some((quantity) => quantity > 0),
    ),
  ),
  subject: mailText(40),
  message: mailText(300),
  days: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 365 })),
});

export const $countPlayers = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .handler(() => run(Effect.flatMap(Gifts, (gifts) => gifts.countPlayers)));

export type GiftResult = "sent" | "no_such_player" | "player_count_changed";

export const $sendGift = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Schema.Struct({ playerId: PlayerId, gift: GiftRequest })))
  .handler(({ data, context }) =>
    run(
      Effect.flatMap(Gifts, (gifts) =>
        gifts.sendToPlayer(context.admin, data.playerId, data.gift),
      ).pipe(
        Effect.as<GiftResult>("sent"),
        Effect.catchTag("NoSuchPlayer", () => Effect.succeed<GiftResult>("no_such_player")),
      ),
    ),
  );

export const $sendGiftToEveryone = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Schema.Struct({ players: Schema.Int, gift: GiftRequest })))
  .handler(({ data, context }) =>
    run(
      Effect.flatMap(Gifts, (gifts) =>
        gifts.sendToEveryone(context.admin, data.players, data.gift),
      ).pipe(
        Effect.as<GiftResult>("sent"),
        Effect.catchTag("PlayerCountChanged", () =>
          Effect.succeed<GiftResult>("player_count_changed"),
        ),
      ),
    ),
  );

export const $fetchActivity = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.Struct({
        kind: Schema.optional(Schema.Literals(["gift_sent"])),
        playerId: Schema.optional(PlayerId),
        before: Schema.optional(Schema.Int),
      }),
    ),
  )
  .handler(({ data }) => run(Effect.flatMap(ActivityLog, (log) => log.list(data))));

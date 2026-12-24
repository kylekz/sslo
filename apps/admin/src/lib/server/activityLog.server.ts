import type { Admin } from "@sslo/auth/AdminSessions";
import type { AdminAction } from "@sslo/content/adminActions";
import { Database } from "@sslo/database/Database";
import { adminActions, memberships, players } from "@sslo/database/schema";
import { and, desc, eq, lt, sql } from "drizzle-orm";
import { Context, DateTime, Effect, Layer } from "effect";

const PAGE = 30;

export type CatalogAction = Extract<AdminAction, { kind: "catalog_changed" }>;

const make = Effect.gen(function* () {
  const { db } = yield* Database;

  /** Writes down what an admin did, and tells whether this ID was new. */
  const record = Effect.fn("ActivityLog.record")(function* (
    admin: Admin,
    action: AdminAction,
    {
      id = crypto.randomUUID(),
      playerId,
    }: { readonly id?: string; readonly playerId?: number } = {},
  ) {
    const added = yield* db
      .insert(adminActions)
      .values({
        id,
        adminId: admin.id,
        action,
        playerId,
        createdAt: DateTime.toDateUtc(yield* DateTime.now),
      })
      .onConflictDoNothing()
      .returning({ id: adminActions.id });
    return added.length > 0;
  }, Effect.orDie);

  /** Writes down a change of something players can collect. */
  const recordChange = (
    admin: Admin,
    subject: CatalogAction["subject"],
    change: CatalogAction["change"],
    name: string,
  ) => record(admin, { kind: "catalog_changed", subject, change, name });

  /** Newest first. `before` is the time of the last entry someone has already seen. */
  const list = Effect.fn("ActivityLog.list")(function* ({
    kind,
    playerId,
    before,
    limit = PAGE,
  }: {
    readonly kind?: AdminAction["kind"];
    readonly playerId?: number;
    readonly before?: number;
    readonly limit?: number;
  }) {
    const rows = yield* db
      .select({
        id: adminActions.id,
        action: adminActions.action,
        admin: memberships.username,
        playerId: players.id,
        nickname: players.nickname,
        createdAt: adminActions.createdAt,
      })
      .from(adminActions)
      .leftJoin(memberships, eq(memberships.id, adminActions.adminId))
      .leftJoin(players, eq(players.id, adminActions.playerId))
      .where(
        and(
          kind === undefined ? undefined : eq(sql`${adminActions.action}->>'kind'`, kind),
          playerId === undefined ? undefined : eq(adminActions.playerId, playerId),
          before === undefined ? undefined : lt(adminActions.createdAt, new Date(before)),
        ),
      )
      .orderBy(desc(adminActions.createdAt))
      .limit(limit + 1);
    return {
      entries: rows.slice(0, limit).map((row) => ({ ...row, createdAt: row.createdAt.getTime() })),
      hasMore: rows.length > limit,
    };
  }, Effect.orDie);

  return { record, recordChange, list };
});

export class ActivityLog extends Context.Service<ActivityLog, Effect.Success<typeof make>>()(
  "@sslo/admin/ActivityLog",
) {
  static readonly layer = Layer.effect(ActivityLog, make);
}

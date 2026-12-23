CREATE TABLE "admin_actions" (
	"id" uuid PRIMARY KEY,
	"admin_id" integer,
	"action" jsonb NOT NULL,
	"player_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content_draft" (
	"id" smallint PRIMARY KEY DEFAULT 1,
	"content" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "content_draft_only_one" CHECK ("id" = 1)
);
--> statement-breakpoint
CREATE TABLE "content_revisions" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "content_revisions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"content" jsonb NOT NULL,
	"published_by" integer,
	"published_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "plays" ADD COLUMN "diamonds" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "admin_actions_created_at_index" ON "admin_actions" ("created_at");--> statement-breakpoint
CREATE INDEX "admin_actions_admin_id_index" ON "admin_actions" ("admin_id");--> statement-breakpoint
CREATE INDEX "admin_actions_player_id_created_at_index" ON "admin_actions" ("player_id","created_at");--> statement-breakpoint
CREATE INDEX "content_revisions_published_at_index" ON "content_revisions" ("published_at");--> statement-breakpoint
CREATE INDEX "content_revisions_published_by_index" ON "content_revisions" ("published_by");--> statement-breakpoint
ALTER TABLE "admin_actions" ADD CONSTRAINT "admin_actions_admin_id_memberships_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "memberships"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "admin_actions" ADD CONSTRAINT "admin_actions_player_id_players_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "content_revisions" ADD CONSTRAINT "content_revisions_published_by_memberships_id_fkey" FOREIGN KEY ("published_by") REFERENCES "memberships"("id") ON DELETE SET NULL;
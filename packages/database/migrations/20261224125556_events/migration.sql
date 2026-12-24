CREATE TABLE "collecting_events" (
	"code" integer PRIMARY KEY,
	"name" text NOT NULL,
	"korean_name" text,
	"item" text NOT NULL,
	"korean_item" text,
	"description" text NOT NULL,
	"korean_description" text,
	"help" text NOT NULL,
	"korean_help" text,
	"item_picture" text NOT NULL,
	"background" text NOT NULL,
	"banner" text,
	"normal_price" integer NOT NULL,
	"normal_contents" jsonb NOT NULL,
	"premium_price" integer NOT NULL,
	"premium_diamonds" integer NOT NULL,
	"premium_hours" smallint NOT NULL,
	"premium_per_day" smallint NOT NULL,
	"premium_contents" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "collecting_progress" (
	"player_id" integer,
	"run_id" integer,
	"items" integer DEFAULT 0 NOT NULL,
	"normal_opened_at" timestamp with time zone,
	"premium_opened_at" timestamp with time zone,
	"premium_opened" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "collecting_progress_pkey" PRIMARY KEY("player_id","run_id"),
	CONSTRAINT "collecting_progress_items_not_negative" CHECK ("items" >= 0)
);
--> statement-breakpoint
ALTER TABLE "plays" ADD COLUMN "event_items" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "collecting_progress" ADD CONSTRAINT "collecting_progress_player_id_players_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE;
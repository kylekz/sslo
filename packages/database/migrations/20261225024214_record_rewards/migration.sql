CREATE TYPE "record_kind" AS ENUM('month', 'season');--> statement-breakpoint
CREATE TABLE "record_rewards" (
	"player_id" integer,
	"kind" "record_kind",
	"period" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "record_rewards_pkey" PRIMARY KEY("player_id","kind","period")
);
--> statement-breakpoint
ALTER TABLE "record_rewards" ADD CONSTRAINT "record_rewards_player_id_players_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE;
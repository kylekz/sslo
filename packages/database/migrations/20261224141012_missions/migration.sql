CREATE TYPE "mission_period" AS ENUM('daily', 'weekly');--> statement-breakpoint
CREATE TYPE "mission_use" AS ENUM('always', 'pool', 'never');--> statement-breakpoint
CREATE TABLE "event_missions" (
	"code" integer PRIMARY KEY,
	"event_code" integer NOT NULL,
	"tab" smallint NOT NULL,
	"position" smallint NOT NULL,
	"title" text NOT NULL,
	"korean_title" text,
	"text" text NOT NULL,
	"korean_text" text,
	"goal" jsonb NOT NULL,
	"reward" jsonb NOT NULL,
	"link" jsonb
);
--> statement-breakpoint
CREATE TABLE "mission_events" (
	"code" integer PRIMARY KEY,
	"name" text NOT NULL,
	"korean_name" text,
	"help" text NOT NULL,
	"korean_help" text,
	"banner" text NOT NULL,
	"footer" text NOT NULL,
	"backdrop" text NOT NULL,
	"footer_title" text NOT NULL,
	"korean_footer_title" text
);
--> statement-breakpoint
CREATE TABLE "mission_tabs" (
	"event_code" integer,
	"position" smallint,
	"title" text NOT NULL,
	"korean_title" text,
	"description" text NOT NULL,
	"korean_description" text,
	"background" text NOT NULL,
	CONSTRAINT "mission_tabs_pkey" PRIMARY KEY("event_code","position")
);
--> statement-breakpoint
CREATE TABLE "regular_missions" (
	"code" smallint PRIMARY KEY,
	"period" "mission_period" NOT NULL,
	"position" smallint NOT NULL,
	"use" "mission_use" NOT NULL,
	"title" text NOT NULL,
	"korean_title" text,
	"text" text NOT NULL,
	"korean_text" text,
	"goal" jsonb NOT NULL,
	"reward" jsonb NOT NULL,
	"link" jsonb
);
--> statement-breakpoint
ALTER TABLE "mission_progress" ADD COLUMN "run_id" integer;--> statement-breakpoint
ALTER TABLE "mission_progress" ADD COLUMN "counted" integer[] DEFAULT '{}'::integer[] NOT NULL;--> statement-breakpoint
ALTER TABLE "mission_progress" ALTER COLUMN "period" DROP NOT NULL;--> statement-breakpoint
CREATE INDEX "event_missions_event_code_tab_index" ON "event_missions" ("event_code","tab");--> statement-breakpoint
CREATE UNIQUE INDEX "mission_progress_run_key" ON "mission_progress" ("player_id","run_id","mission_code");--> statement-breakpoint
ALTER TABLE "event_missions" ADD CONSTRAINT "event_missions_Lb2CpCuHx1Gy_fkey" FOREIGN KEY ("event_code","tab") REFERENCES "mission_tabs"("event_code","position") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "mission_tabs" ADD CONSTRAINT "mission_tabs_event_code_mission_events_code_fkey" FOREIGN KEY ("event_code") REFERENCES "mission_events"("code") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "mission_progress" ADD CONSTRAINT "mission_progress_one_owner" CHECK (num_nonnulls("period", "run_id") = 1);
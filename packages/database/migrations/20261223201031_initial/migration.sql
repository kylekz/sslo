CREATE TYPE "collectible_kind" AS ENUM('artist_pack');--> statement-breakpoint
CREATE TYPE "currency" AS ENUM('diamond', 'rhythm_point', 'headphone');--> statement-breakpoint
CREATE TYPE "favorite_kind" AS ENUM('song', 'group', 'book_group');--> statement-breakpoint
CREATE TYPE "membership_token_kind" AS ENUM('access', 'refresh', 'password_reset');--> statement-breakpoint
CREATE TABLE "attendance" (
	"player_id" integer,
	"day" date,
	CONSTRAINT "attendance_pkey" PRIMARY KEY("player_id","day")
);
--> statement-breakpoint
CREATE TABLE "attendance_bonuses" (
	"player_id" integer,
	"month" integer,
	"streak" smallint,
	CONSTRAINT "attendance_bonuses_pkey" PRIMARY KEY("player_id","month","streak")
);
--> statement-breakpoint
CREATE TABLE "card_book" (
	"player_id" integer,
	"card_code" integer,
	"grade" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "card_book_pkey" PRIMARY KEY("player_id","card_code")
);
--> statement-breakpoint
CREATE TABLE "cards" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "cards_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"player_id" integer NOT NULL,
	"card_code" integer NOT NULL,
	"grade" smallint NOT NULL,
	"level" smallint NOT NULL,
	"energy" smallint NOT NULL,
	"score" smallint NOT NULL,
	"is_equipped" boolean DEFAULT false NOT NULL,
	"is_locked" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "collectibles" (
	"player_id" integer,
	"kind" "collectible_kind",
	"code" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "collectibles_pkey" PRIMARY KEY("player_id","kind","code")
);
--> statement-breakpoint
CREATE TABLE "email_codes" (
	"membership_id" integer PRIMARY KEY,
	"code_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "favorites" (
	"player_id" integer,
	"kind" "favorite_kind",
	"code" integer,
	CONSTRAINT "favorites_pkey" PRIMARY KEY("player_id","kind","code")
);
--> statement-breakpoint
CREATE TABLE "guest_logins" (
	"id" uuid PRIMARY KEY,
	"secret_hash" text NOT NULL,
	"player_id" integer NOT NULL UNIQUE,
	"ends_membership" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "league_groups" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "league_groups_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"week" date NOT NULL,
	"league_class" smallint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "league_members" (
	"player_id" integer,
	"week" date,
	"group_id" integer NOT NULL,
	"rewarded_at" timestamp with time zone,
	CONSTRAINT "league_members_pkey" PRIMARY KEY("player_id","week")
);
--> statement-breakpoint
CREATE TABLE "ledger" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "ledger_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"player_id" integer NOT NULL,
	"currency" "currency" NOT NULL,
	"change" integer NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mail" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "mail_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"player_id" integer NOT NULL,
	"gift" jsonb NOT NULL,
	"subject" text NOT NULL,
	"description" text NOT NULL,
	"taken_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "membership_tokens" (
	"token_hash" text PRIMARY KEY,
	"membership_id" integer NOT NULL,
	"kind" "membership_token_kind" NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "memberships" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "memberships_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"username" text NOT NULL,
	"password_hash" text NOT NULL,
	"email" text,
	"email_verified_at" timestamp with time zone,
	"player_id" integer UNIQUE,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mission_progress" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "mission_progress_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"player_id" integer NOT NULL,
	"mission_code" integer NOT NULL,
	"period" date NOT NULL,
	"progress" integer DEFAULT 0 NOT NULL,
	"claimed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "monthly_scores" (
	"player_id" integer,
	"song_code" integer,
	"month" integer,
	"score" integer NOT NULL,
	"difficulty" smallint NOT NULL,
	"stars" smallint NOT NULL,
	"deck" jsonb NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "monthly_scores_pkey" PRIMARY KEY("player_id","song_code","month")
);
--> statement-breakpoint
CREATE TABLE "play_time" (
	"player_id" integer,
	"day" date,
	"started_at" timestamp with time zone NOT NULL,
	"reached" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "play_time_pkey" PRIMARY KEY("player_id","day")
);
--> statement-breakpoint
CREATE TABLE "play_time_rewards" (
	"player_id" integer,
	"day" date,
	"reward" smallint,
	CONSTRAINT "play_time_rewards_pkey" PRIMARY KEY("player_id","day","reward")
);
--> statement-breakpoint
CREATE TABLE "players" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "players_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"nickname" text,
	"language" smallint DEFAULT 1 NOT NULL,
	"diamonds" integer DEFAULT 0 NOT NULL,
	"rhythm_points" integer DEFAULT 0 NOT NULL,
	"headphones" integer DEFAULT 0 NOT NULL,
	"card_slots_bought" integer DEFAULT 0 NOT NULL,
	"theme_changers" integer DEFAULT 0 NOT NULL,
	"leader_card_id" integer,
	"favorite_card_id" integer,
	"favorite_theme" integer,
	"favorite_background" integer,
	"profile_picture" integer,
	"profile_color_top" text,
	"profile_color_bottom" text,
	"status_message" text,
	"equipped_backgrounds" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"equipped_artist_pack" integer,
	"has_member_gift" boolean DEFAULT false NOT NULL,
	"league_class" smallint DEFAULT 0 NOT NULL,
	"next_card_achievement" integer DEFAULT 0 NOT NULL,
	"next_theme_achievement" integer DEFAULT 1000 NOT NULL,
	"headphone_charged_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "players_balances_not_negative" CHECK (least("diamonds", "rhythm_points", "headphones", "theme_changers") >= 0)
);
--> statement-breakpoint
CREATE TABLE "plays" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "plays_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"player_id" integer NOT NULL,
	"song_code" integer NOT NULL,
	"group_code" integer NOT NULL,
	"difficulty" smallint NOT NULL,
	"is_rehearsal" boolean NOT NULL,
	"deck" jsonb NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	"score" integer,
	"miss" smallint,
	"good" smallint,
	"perfect" smallint,
	"super_perfect" smallint,
	"max_combo" smallint,
	"rhythm_points" integer DEFAULT 0 NOT NULL,
	"league_bonus" integer DEFAULT 0 NOT NULL,
	"rejection" text
);
--> statement-breakpoint
CREATE TABLE "rolls" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "rolls_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"player_id" integer NOT NULL,
	"subject" text NOT NULL,
	"detail" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"token_hash" text PRIMARY KEY,
	"player_id" integer NOT NULL,
	"is_replaced" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "song_stars" (
	"player_id" integer,
	"song_code" integer,
	"difficulty" smallint,
	"stars" smallint NOT NULL,
	"is_all_perfect" boolean NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "song_stars_pkey" PRIMARY KEY("player_id","song_code","difficulty")
);
--> statement-breakpoint
CREATE INDEX "cards_player_id_index" ON "cards" ("player_id");--> statement-breakpoint
CREATE INDEX "league_groups_week_league_class_index" ON "league_groups" ("week","league_class");--> statement-breakpoint
CREATE INDEX "league_members_group_id_index" ON "league_members" ("group_id");--> statement-breakpoint
CREATE INDEX "ledger_player_id_id_index" ON "ledger" ("player_id","id");--> statement-breakpoint
CREATE INDEX "mail_player_id_index" ON "mail" ("player_id");--> statement-breakpoint
CREATE INDEX "mail_expires_at_index" ON "mail" ("expires_at");--> statement-breakpoint
CREATE INDEX "membership_tokens_membership_id_index" ON "membership_tokens" ("membership_id");--> statement-breakpoint
CREATE INDEX "membership_tokens_expires_at_index" ON "membership_tokens" ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "memberships_username_key" ON "memberships" (lower("username"));--> statement-breakpoint
CREATE UNIQUE INDEX "memberships_email_key" ON "memberships" (lower("email")) WHERE "email_verified_at" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "mission_progress_key" ON "mission_progress" ("player_id","period","mission_code");--> statement-breakpoint
CREATE INDEX "monthly_scores_song_code_month_score_index" ON "monthly_scores" ("song_code","month","score" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "players_nickname_key" ON "players" (lower("nickname"));--> statement-breakpoint
CREATE INDEX "players_nickname_search" ON "players" (lower("nickname") text_pattern_ops);--> statement-breakpoint
CREATE INDEX "players_leader_card_id_index" ON "players" ("leader_card_id");--> statement-breakpoint
CREATE INDEX "players_favorite_card_id_index" ON "players" ("favorite_card_id");--> statement-breakpoint
CREATE INDEX "plays_player_id_completed_at_index" ON "plays" ("player_id","completed_at");--> statement-breakpoint
CREATE INDEX "rolls_player_id_id_index" ON "rolls" ("player_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_one_active_key" ON "sessions" ("player_id") WHERE not "is_replaced";--> statement-breakpoint
CREATE INDEX "sessions_player_id_index" ON "sessions" ("player_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_at_index" ON "sessions" ("expires_at");--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_player_id_players_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "attendance_bonuses" ADD CONSTRAINT "attendance_bonuses_player_id_players_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "card_book" ADD CONSTRAINT "card_book_player_id_players_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "cards" ADD CONSTRAINT "cards_player_id_players_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "collectibles" ADD CONSTRAINT "collectibles_player_id_players_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "email_codes" ADD CONSTRAINT "email_codes_membership_id_memberships_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "memberships"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "favorites" ADD CONSTRAINT "favorites_player_id_players_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "guest_logins" ADD CONSTRAINT "guest_logins_player_id_players_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "league_members" ADD CONSTRAINT "league_members_player_id_players_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "league_members" ADD CONSTRAINT "league_members_group_id_league_groups_id_fkey" FOREIGN KEY ("group_id") REFERENCES "league_groups"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ledger" ADD CONSTRAINT "ledger_player_id_players_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "mail" ADD CONSTRAINT "mail_player_id_players_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "membership_tokens" ADD CONSTRAINT "membership_tokens_membership_id_memberships_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "memberships"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_player_id_players_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "mission_progress" ADD CONSTRAINT "mission_progress_player_id_players_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "monthly_scores" ADD CONSTRAINT "monthly_scores_player_id_players_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "play_time" ADD CONSTRAINT "play_time_player_id_players_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "play_time_rewards" ADD CONSTRAINT "play_time_rewards_player_id_players_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "players" ADD CONSTRAINT "players_leader_card_id_cards_id_fkey" FOREIGN KEY ("leader_card_id") REFERENCES "cards"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "players" ADD CONSTRAINT "players_favorite_card_id_cards_id_fkey" FOREIGN KEY ("favorite_card_id") REFERENCES "cards"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "plays" ADD CONSTRAINT "plays_player_id_players_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "rolls" ADD CONSTRAINT "rolls_player_id_players_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_player_id_players_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "song_stars" ADD CONSTRAINT "song_stars_player_id_players_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE;
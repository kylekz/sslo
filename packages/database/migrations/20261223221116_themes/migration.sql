CREATE TABLE "card_designs" (
	"code" integer PRIMARY KEY,
	"theme_code" integer NOT NULL,
	"member_code" integer NOT NULL,
	"is_prism" boolean NOT NULL,
	"small_picture" text NOT NULL,
	"large_picture" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pictures" (
	"hash" text PRIMARY KEY,
	"png" bytea NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "theme_releases" (
	"id" integer PRIMARY KEY,
	"ten_offer" integer,
	"one_offer" integer,
	"ten_picture" text,
	"one_picture" text,
	"backdrop" text,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "themes" (
	"code" integer PRIMARY KEY,
	"release_id" integer NOT NULL,
	"name" text NOT NULL,
	"group_code" integer NOT NULL,
	"frame" smallint DEFAULT 0 NOT NULL,
	"small_name" text NOT NULL,
	"large_name" text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "card_designs_theme_code_member_code_is_prism_index" ON "card_designs" ("theme_code","member_code","is_prism");--> statement-breakpoint
CREATE INDEX "themes_release_id_index" ON "themes" ("release_id");--> statement-breakpoint
ALTER TABLE "card_designs" ADD CONSTRAINT "card_designs_theme_code_themes_code_fkey" FOREIGN KEY ("theme_code") REFERENCES "themes"("code") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "themes" ADD CONSTRAINT "themes_release_id_theme_releases_id_fkey" FOREIGN KEY ("release_id") REFERENCES "theme_releases"("id") ON DELETE CASCADE;
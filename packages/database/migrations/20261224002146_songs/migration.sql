CREATE TABLE "song_details" (
	"song_code" integer PRIMARY KEY,
	"track_number" smallint NOT NULL,
	"released_on" date NOT NULL,
	"genre" smallint NOT NULL,
	"audio" text NOT NULL,
	"preview" text NOT NULL,
	"easy" text NOT NULL,
	"normal" text NOT NULL,
	"hard" text NOT NULL,
	"seconds" double precision NOT NULL,
	"easy_notes" smallint NOT NULL,
	"normal_notes" smallint NOT NULL,
	"hard_notes" smallint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "song_files" (
	"name" text PRIMARY KEY,
	"content" bytea NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "groups" ADD COLUMN "album_picture" text;--> statement-breakpoint
ALTER TABLE "groups" ADD COLUMN "album_colour" text;--> statement-breakpoint
ALTER TABLE "groups" ADD COLUMN "album_text_colour" text;--> statement-breakpoint
ALTER TABLE "songs" ADD COLUMN "is_hidden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "song_details" ADD CONSTRAINT "song_details_song_code_songs_code_fkey" FOREIGN KEY ("song_code") REFERENCES "songs"("code") ON DELETE CASCADE;
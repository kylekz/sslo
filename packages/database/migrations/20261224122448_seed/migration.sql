CREATE TYPE "seed" AS ENUM('retail', 'custom');--> statement-breakpoint
CREATE TABLE "database_seed" (
	"id" smallint PRIMARY KEY DEFAULT 1,
	"seed" "seed" NOT NULL,
	CONSTRAINT "database_seed_only_one" CHECK ("id" = 1)
);

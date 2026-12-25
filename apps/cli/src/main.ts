import { BunRuntime, BunServices } from "@effect/platform-bun";
import { Effect } from "effect";
import { Command } from "effect/cli";
import { album, event, seed, song, theme, wallpaper } from "./commands/content.ts";
import { build, code, dump, emulator, iphone, setup, simulator, text } from "./commands/game.ts";
import { admin, cards, compose, sandbox, up } from "./commands/server.ts";

const sslo = Command.make("sslo").pipe(
  Command.withDescription(
    "Everything for the SuperStar LOONA revival. Uses the settings in .env, or with --prod in front, .env.prod",
  ),
  Command.withSubcommands([
    { group: "Set up", commands: [setup, dump, build] },
    { group: "Run", commands: [up, compose, sandbox, admin, cards] },
    { group: "Play", commands: [emulator, simulator, iphone] },
    { group: "New content", commands: [album, theme, event, wallpaper, song, seed] },
    { group: "Look inside", commands: [code, text] },
  ]),
);

Command.run(sslo, { version: "1.0.0" }).pipe(Effect.provide(BunServices.layer), BunRuntime.runMain);

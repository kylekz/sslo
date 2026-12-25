import { Config, Console, Effect, Option } from "effect";
import { Argument, Command, Flag } from "effect/cli";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { attempt, LAUNCHER, refuse, REPOSITORY, run, shell } from "../shell.ts";

export const setup = Command.make(
  "setup",
  {},
  Effect.fn(function* () {
    yield* attempt(async () => (await import("@sslo/toolkit/game/unpack")).unpack());
    if (!existsSync(join(REPOSITORY, "content/dump")))
      return yield* refuse(
        "content/dump is missing: the tables, pictures and songs that the game downloads. The README says how to get it",
      );
    // Started again, because the settings may only have been written just now
    yield* run(LAUNCHER, ["build", "tables"]);
  }),
).pipe(Command.withDescription("Unpack the game in content/, write .env and build the tables"));

export const dump = Command.make(
  "dump",
  {
    build: Argument.File("build.apk", { mustExist: true }).pipe(
      Argument.withDescription("A fan-made build that contains the game's downloads"),
    ),
  },
  ({ build }) =>
    attempt(async () => (await import("@sslo/toolkit/game/dump")).makeDump(resolve(build))),
).pipe(Command.withDescription("Take the game's downloads out of a fan-made build"));

const skipTutorial = Flag.Boolean("skip-tutorial").pipe(
  Flag.withFallbackConfig(Config.Boolean("SKIP_TUTORIAL")),
  Flag.withDefault(false),
  Flag.withDescription("Never ask whether to play the tutorial. Also a setting: SKIP_TUTORIAL"),
);

const testTools = Flag.Boolean("test-tools").pipe(
  Flag.withDefault(false),
  Flag.withDescription("Add shortcuts for development to the settings of the game"),
);

export const build = Command.make(
  "build",
  {
    targets: Argument.Literals("what", ["tables", "android", "iphone"]).pipe(
      Argument.variadic({ min: 1 }),
      Argument.withDescription("The game's data tables, or the game itself"),
    ),
    isSkippingTutorial: skipTutorial,
    hasTestTools: testTools,
  },
  Effect.fn(function* ({ targets, isSkippingTutorial, hasTestTools }) {
    const server = yield* Config.NonEmptyString("PUBLIC_URL").pipe(
      Effect.mapError(() => refuse("PUBLIC_URL is missing in the settings")),
    );
    const options = { server, isSkippingTutorial, hasTestTools };
    const work = {
      tables: async () =>
        (await import("@sslo/toolkit/game/assets")).buildAssets(new URL("/cdn", server).href),
      android: async () => (await import("@sslo/toolkit/game/android")).buildAndroid(options),
      iphone: async () => (await import("@sslo/toolkit/game/iphone")).buildIphone(options),
    };
    for (const target of new Set(targets)) yield* attempt(work[target]);
  }),
).pipe(
  Command.withDescription("Build what contains the address of the server, which is PUBLIC_URL"),
  Command.withExamples([
    { command: "sslo build tables android", description: "After changing PUBLIC_URL" },
    { command: "sslo --prod build iphone --skip-tutorial", description: "For the real server" },
  ]),
);

const emulatorTools = () => import("@sslo/toolkit/game/emulator");

/** The ones that need nothing else. */
const actions = {
  boot: "Start the emulator called sslo",
  off: "Turn the emulator off",
  install: "Install the game that `build android` made",
  start: "Open the game",
  stop: "Close the game, so that it remembers its downloads",
  reset: "Delete the player and all downloads, like on a new phone",
};

const action = <const Name extends keyof typeof actions>(name: Name) =>
  Command.make(name, {}, () =>
    attempt(async () => {
      const { boot, turnOff: off, install, start, stop, reset } = await emulatorTools();
      await { boot, off, install, start, stop, reset }[name]();
    }),
  ).pipe(Command.withDescription(actions[name]));

const shot = Command.make("shot", { file: Argument.String("file.png") }, ({ file }) =>
  attempt(async () => (await emulatorTools()).takeScreenshot(resolve(file))),
).pipe(Command.withDescription("Take a screenshot, 1000 pixels wide"));

const tap = Command.make("tap", { x: Argument.Finite("x"), y: Argument.Finite("y") }, ({ x, y }) =>
  attempt(async () => (await emulatorTools()).tap(x, y)),
).pipe(Command.withDescription("Touch a place, in the coordinates of a screenshot"));

const type = Command.make("type", { text: Argument.String("text") }, ({ text }) =>
  attempt(async () => (await emulatorTools()).type(text)),
).pipe(Command.withDescription("Write into the field that was tapped before"));

const log = Command.make("log", {}, () =>
  attempt(async () => (await emulatorTools()).readLog()).pipe(Effect.flatMap(Console.log)),
).pipe(Command.withDescription("What the game printed since it was opened, with its errors"));

const play = Command.make(
  "play",
  {
    isAgain: Flag.Boolean("again").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Press the button for another try, after a song that ended early"),
    ),
  },
  ({ isAgain }) =>
    attempt(async () => {
      const [{ play: playSong, pressStart }, { watchPlay }] = await Promise.all([
        import("@sslo/toolkit/game/player"),
        import("@sslo/server/scripts/watch-play"),
      ]);
      return watchPlay({ start: () => pressStart(isAgain), play: playSong });
    }).pipe(Effect.flatMap(Console.log)),
).pipe(Command.withDescription("Start the song that is chosen in the game, and hit every note"));

export const emulator = Command.make("emulator").pipe(
  Command.withDescription("Drive the game in the Android emulator, see docs/emulator.md"),
  Command.withSubcommands([
    action("boot"),
    action("off"),
    action("install"),
    action("start"),
    action("stop"),
    action("reset"),
    shot,
    tap,
    type,
    play,
    log,
  ]),
);

export const simulator = Command.make(
  "simulator",
  {
    device: Flag.String("device").pipe(
      Flag.optional,
      Flag.withDescription('Its name, such as "iPhone 18 Pro". Otherwise the one that runs'),
    ),
    isSkippingTutorial: skipTutorial,
    hasTestTools: testTools,
  },
  ({ device, ...options }) =>
    attempt(async () =>
      (await import("@sslo/toolkit/game/simulator")).startInSimulator(
        options,
        Option.getOrUndefined(device),
      ),
    ),
).pipe(
  Command.withDescription("Build the iPhone game for the simulator of this Mac, and open it"),
  Command.withExamples([
    { command: "sslo simulator --test-tools", description: "Next to sslo sandbox … --simulator" },
  ]),
);

export const iphone = Command.make(
  "iphone",
  {
    step: Argument.Literals("what", ["install", "start", "sign"]).pipe(
      Argument.withDescription("install also signs. start needs an unlocked iPhone"),
    ),
  },
  ({ step }) => shell("iphone.sh", step),
).pipe(Command.withDescription("Put the game on the iPhone, with a cable or over Wi-Fi"));

const game = Argument.Literals("game", ["android", "iphone"]);

export const text = Command.make(
  "text",
  {
    game,
    part: Argument.String("text").pipe(
      Argument.withDescription("Exact text, because some texts are keys that nobody should print"),
    ),
  },
  ({ game: version, part }) =>
    attempt(async () => (await import("@sslo/toolkit/code/lookup")).showTexts(version, part)),
).pipe(Command.withDescription("Find a text in the original game's code"));

export const code = Command.make(
  "code",
  {
    game,
    patterns: Argument.String("pattern").pipe(
      Argument.variadic({ min: 1 }),
      Argument.withDescription(
        "Regular expressions for Class::method, or with class: in front, for classes whose fields to show",
      ),
    ),
    isListingCallers: Flag.Boolean("callers").pipe(
      Flag.withDefault(false),
      Flag.withDescription("What calls the method, instead of its code"),
    ),
    isListing: Flag.Boolean("names").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Only the names of the methods, with parameters and results"),
    ),
    isBrief: Flag.Boolean("brief").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Only the lines that load something with a name, or call a method"),
    ),
  },
  ({ game: version, patterns, isListingCallers, ...options }) =>
    attempt(async () => {
      const { showCallers, showCode } = await import("@sslo/toolkit/code/lookup");
      await (isListingCallers
        ? showCallers(version, patterns)
        : showCode(version, patterns, options));
    }),
).pipe(
  Command.withDescription("Look up the original game's code"),
  Command.withExamples([
    { command: "sslo code android 'StarPass::buyTier$'", description: "The code of a method" },
    { command: "sslo code android 'class:^StarPass$'", description: "The fields of a class" },
  ]),
);

/** Runs the iPhone game in the simulator of a Mac with Apple silicon, although it is only made for real iPhones. */
import { Schema } from "effect";
import { mkdir, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { SIMULATOR_SERVER } from "./addresses.ts";
import type { BuildOptions } from "./code.ts";
import { OUTPUT } from "./folders.ts";
import { writeIphoneGame } from "./iphone.ts";
import { IPHONE_APP } from "./packages.ts";

const GAME = "com.dalcomsoft.sslo";
/** The first simulator for Apple silicon. */
const OLDEST_SYSTEM = "14.0";
/** With a newer one, iOS refuses the frameworks of the game, because they name some folders twice. */
const FRAMEWORK_SDK = "14.0";
/** The game needs a current one to use the whole screen, see useWholeScreen in iphone.ts. */
const APP_SDK = "27.1";
/** How a program for Apple silicon starts. */
const PROGRAM = 0xfeedfacf;

const isProgram = async (file: string): Promise<boolean> => {
  const start = await Bun.file(file).slice(0, 4).arrayBuffer();
  return start.byteLength === 4 && new DataView(start).getUint32(0, true) === PROGRAM;
};

/** Every program says which system it is for. The code itself is the same, because both run on Apple silicon. */
const convert = async (file: string, sdk: string): Promise<void> => {
  const converted = `${file}.converted`;
  await Bun.$`xcrun vtool -set-build-version iossim ${OLDEST_SYSTEM} ${sdk} -replace -output ${converted} ${file}`.quiet();
  await Bun.$`mv ${converted} ${file}`.quiet();
};

const buildForSimulator = async (options: Omit<BuildOptions, "server">): Promise<string> => {
  const folder = join(OUTPUT, "patched/simulator");
  await rm(folder, { recursive: true, force: true });
  await mkdir(folder, { recursive: true });
  const archive = join(folder, "game.ipa");
  await writeIphoneGame({ ...options, server: SIMULATOR_SERVER }, "simulator", archive);
  await Bun.$`ditto -x -k ${archive} ${folder}`.quiet();
  await rm(archive);

  const app = join(folder, IPHONE_APP);
  const frameworks = join(app, "Frameworks");
  const files = await readdir(frameworks, { recursive: true, withFileTypes: true });
  for (const entry of files) {
    const file = join(entry.parentPath, entry.name);
    if (entry.isFile() && (await isProgram(file))) await convert(file, FRAMEWORK_SDK);
  }
  await convert(join(app, "SuperStarLOONA"), APP_SDK);
  await Bun.$`plutil -replace CFBundleSupportedPlatforms -json '["iPhoneSimulator"]' ${join(app, "Info.plist")}`.quiet();
  await Bun.$`plutil -replace MinimumOSVersion -string ${OLDEST_SYSTEM} ${join(app, "Info.plist")}`.quiet();
  const parts = (await readdir(frameworks)).map((name) => join(frameworks, name));
  await Bun.$`codesign --force --sign - --timestamp=none ${parts}`.quiet();
  await Bun.$`codesign --force --sign - --timestamp=none ${app}`.quiet();
  return app;
};

const Devices = Schema.fromJsonString(
  Schema.Struct({
    devices: Schema.Record(
      Schema.String,
      Schema.Array(
        Schema.Struct({ name: Schema.String, udid: Schema.String, state: Schema.String }),
      ),
    ),
  }),
);

/** The one that was asked for, or else one that already runs, or the first iPhone. */
const findDevice = async (wanted: string | undefined) => {
  const list = await Bun.$`xcrun simctl list devices available --json`.quiet().text();
  const iphones = Object.values(Schema.decodeUnknownSync(Devices)(list).devices)
    .flat()
    .filter(({ name }) => (wanted === undefined ? name.startsWith("iPhone") : name === wanted));
  const device = iphones.find(({ state }) => state === "Booted") ?? iphones[0];
  if (device === undefined)
    throw new Error(`There is no simulator ${wanted ?? "of an iPhone"}. Add one in Xcode`);
  return device;
};

export const startInSimulator = async (
  options: Omit<BuildOptions, "server">,
  wanted: string | undefined,
): Promise<void> => {
  const { name, udid, state } = await findDevice(wanted);
  const app = await buildForSimulator(options);
  if (state !== "Booted") {
    await Bun.$`xcrun simctl bootstatus ${udid} -b`.quiet();
    await Bun.$`open -a Simulator`.quiet();
  }
  await Bun.$`xcrun simctl install ${udid} ${app}`.quiet();
  await Bun.$`xcrun simctl launch --terminate-running-process ${udid} ${GAME}`.quiet();
  console.warn(`The game runs on ${name}`);
};

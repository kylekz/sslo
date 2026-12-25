/** Points the iPhone game at a replacement server. The result has to be signed before an iPhone accepts it. */
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { ZipEntry } from "node:zlib";
import { changeAddresses, EMULATOR_SERVER } from "./addresses.ts";
import { type BuildOptions, changeCode, IPHONE_CODE } from "./code.ts";
import { OUTPUT, REPOSITORY } from "./folders.ts";
import { findSources } from "./mod.ts";
import { findIphoneGame, IPHONE_APP } from "./packages.ts";
import { type Change, changeZip } from "./zip.ts";

const CODE = `${IPHONE_APP}Frameworks/UnityFramework.framework/UnityFramework`;

const SETTINGS = {
  // Google's public test ID. The game's own ID brings up an ad consent form that blocks the title screen
  GADApplicationIdentifier: "ca-app-pub-3940256099942544~1458002511",
  FacebookAutoLogAppEventsEnabled: false,
  FacebookAdvertiserIDCollectionEnabled: false,
  // Google's code looks for this before it does anything at launch. It is not in their documents
  GADDelayInitialization: true,
  // The first version with scenes, see useWholeScreen
  MinimumOSVersion: "13.0",
  UIApplicationSceneManifest: {
    UIApplicationSupportsMultipleScenes: false,
    UISceneConfigurations: {
      UIWindowSceneSessionRoleApplication: [
        { UISceneConfigurationName: "Default", UISceneDelegateClassName: "SceneAdapter" },
      ],
    },
  },
};

/** Apple's own tool, because the file is in Apple's binary format. */
const changeSettings = async (original: Buffer): Promise<Buffer> => {
  const folder = await mkdtemp(join(tmpdir(), "sslo-settings-"));
  const file = join(folder, "Info.plist");
  try {
    await Bun.write(file, original);
    for (const [name, value] of Object.entries(SETTINGS))
      await Bun.$`plutil -replace ${name} -json ${JSON.stringify(value)} ${file}`.quiet();
    return Buffer.from(await Bun.file(file).arrayBuffer());
  } finally {
    await rm(folder, { recursive: true });
  }
};

const SDK_VERSION = (27 << 16) | (1 << 8);
const ADAPTER = "@executable_path/Frameworks/SceneAdapter.dylib";
const HEADER_SIZE = 32;
const LOAD_DYLIB = 0xc;
const BUILD_VERSION = 0x32;

/**
 * Lets the game use the whole screen of an iPhone Duo. iOS leaves part of it black for apps built with an SDK older than
 * 27.1, and closes newer ones that do not use scenes. This raises the SDK version the game reports, and makes it load
 * SceneAdapter, which adds the scenes.
 */
const useWholeScreen = (original: Buffer): Buffer => {
  const program = Buffer.from(original);
  const count = program.readUInt32LE(16);
  const size = program.readUInt32LE(20);
  let position = HEADER_SIZE;
  for (let left = count; left > 0; left--) {
    if (program.readUInt32LE(position) === BUILD_VERSION)
      program.writeUInt32LE(SDK_VERSION, position + 16);
    position += program.readUInt32LE(position + 4);
  }
  // Ends with at least one zero, and has a length that can be divided by 8
  const command = Buffer.alloc(24 + ADAPTER.length + 8 - (ADAPTER.length % 8));
  for (const [index, value] of [LOAD_DYLIB, command.length, 24].entries())
    command.writeUInt32LE(value, index * 4);
  command.write(ADAPTER, 24);
  // The new command goes into the unused space before the code
  if (program.subarray(position, position + command.length).some((byte) => byte !== 0))
    throw new Error("The iPhone app has no room for another load command");
  command.copy(program, position);
  program.writeUInt32LE(count + 1, 16);
  program.writeUInt32LE(size + command.length, 20);
  return program;
};

/** What differs in the simulator on a Mac: programs have another kind, and the graphics driver can do less. */
const DESTINATIONS = {
  iphone: {
    sdk: "iphoneos",
    target: "arm64-apple-ios13.0",
    frameworks: ["UIKit", "Foundation"],
    sources: ["SceneAdapter.m"],
  },
  simulator: {
    sdk: "iphonesimulator",
    target: "arm64-apple-ios14.0-simulator",
    frameworks: ["UIKit", "Foundation", "Metal"],
    sources: ["SceneAdapter.m", "SimulatorGraphics.m"],
  },
};
type Destination = keyof typeof DESTINATIONS;

/** Our test tools need no library of their own, because the game already loads this one. */
const buildAdapter = async (
  { hasTestTools }: BuildOptions,
  destination: Destination,
): Promise<Buffer> => {
  const { sdk, target, frameworks, sources } = DESTINATIONS[destination];
  const folder = await mkdtemp(join(tmpdir(), "sslo-adapter-"));
  const library = join(folder, "SceneAdapter.dylib");
  try {
    await Bun.$`xcrun --sdk ${sdk} clang -fobjc-arc -dynamiclib -target ${target} ${frameworks.flatMap((name) => ["-framework", name])} -install_name @rpath/SceneAdapter.dylib -Wno-incompatible-library-redeclaration -o ${library} ${sources.map((name) => join(import.meta.dirname, "../iphone", name))} ${hasTestTools ? await findSources() : []}`.quiet();
    return Buffer.from(await Bun.file(library).arrayBuffer());
  } finally {
    await rm(folder, { recursive: true });
  }
};

/** Writes the patched game into a file. It is not signed yet. */
export const writeIphoneGame = async (
  options: BuildOptions,
  destination: Destination,
  patched: string,
): Promise<void> => {
  const game = await findIphoneGame();
  console.warn(`The iPhone game is ${relative(REPOSITORY, game)}`);
  const addresses = changeAddresses(options.server);
  const change: Change = async (name, read) => {
    // The App Store's own metadata says which country the game was bought in
    if (name.includes("/_CodeSignature/") || name === "iTunesMetadata.plist") return "drop";
    if (name === `${IPHONE_APP}Info.plist`) return changeSettings(await read());
    if (name === `${IPHONE_APP}SuperStarLOONA`) return useWholeScreen(await read());
    if (name === CODE) return changeCode(await read(), IPHONE_CODE, options);
    // The packages of the iPhone also list their folders
    if (!name.startsWith(`${IPHONE_APP}Data/`) || name.endsWith("/")) return "keep";
    const data = await read();
    return addresses.change(data) ? data : "keep";
  };
  const adapter = await ZipEntry.create(
    `${IPHONE_APP}Frameworks/SceneAdapter.dylib`,
    await buildAdapter(options, destination),
    { mode: 0o755 },
  );
  await changeZip(game, patched, change, [adapter]);
  addresses.finish();
};

export const buildIphone = async (options: BuildOptions): Promise<void> => {
  if (options.server === EMULATOR_SERVER)
    throw new Error(
      "Only the Android emulator knows 10.0.2.2. Set PUBLIC_URL to an address the iPhone can reach",
    );
  const patched = join(OUTPUT, "patched/SuperStarLOONA.ipa");
  await mkdir(join(OUTPUT, "patched"), { recursive: true });
  await writeIphoneGame(options, "iphone", patched);
  console.warn(relative(REPOSITORY, patched));
};

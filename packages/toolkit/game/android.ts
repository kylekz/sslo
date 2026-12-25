/** Points the Android game at a replacement server and signs it again. */
import { existsSync } from "node:fs";
import { mkdir, readdir, rm } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import { changeAddresses, renewBuildDate } from "./addresses.ts";
import { ANDROID_HOME, JAVA_HOME } from "./android-tools.ts";
import { ANDROID_CODE, type BuildOptions, changeCode } from "./code.ts";
import { APP, OUTPUT, REPOSITORY } from "./folders.ts";
import { changeManifest } from "./manifest.ts";
import { buildMod, loadMod } from "./mod.ts";
import { BOOT_CONFIG, isGame } from "./packages.ts";
import { type Change, changeZip, withZip } from "./zip.ts";

const FOLDERS_WITH_ADDRESSES = ["assets/bin/Data/", "assets/ss/"];
const CODE = "lib/arm64-v8a/libil2cpp.so";
const SIGNATURE = /^META-INF\/.*\.(SF|RSA|MF)$/;

/** The same for every server, because Android does not replace a game with one that has another signature. */
const KEYSTORE = join(REPOSITORY, "work/debug.keystore");
const PASSWORD = "android";

const createKeystore = () =>
  Bun.$`${join(JAVA_HOME, "bin/keytool")} -genkeypair -keystore ${KEYSTORE} -storepass ${PASSWORD} -alias sslo -keyalg RSA -validity 10000 -dname CN=sslo`.quiet();

const sign = async (unsigned: string, signed: string, tools: string): Promise<void> => {
  const aligned = `${unsigned}.aligned`;
  await Bun.$`${join(tools, "zipalign")} -f -p 4 ${unsigned} ${aligned}`.quiet();
  await Bun.$`${join(tools, "apksigner")} sign --ks ${KEYSTORE} --ks-pass pass:${PASSWORD} --out ${signed} ${aligned}`
    .env({ ...process.env, JAVA_HOME })
    .quiet();
  await Promise.all([rm(unsigned), rm(aligned)]);
};

const findBuildTools = async (): Promise<string> => {
  const folder = join(ANDROID_HOME, "build-tools");
  const newest = (await readdir(folder).catch(() => [])).toSorted(Bun.semver.order).at(-1);
  if (newest === undefined)
    throw new Error(`There are no Android build tools in ${folder}. Set ANDROID_HOME`);
  return join(folder, newest);
};

export const buildAndroid = async (options: BuildOptions): Promise<void> => {
  const folder = join(APP, "packages");
  if (!existsSync(folder)) throw new Error("The game is not unpacked yet. Run the setup first");
  const tools = await findBuildTools();
  if (!existsSync(KEYSTORE)) await createKeystore();
  const output = join(OUTPUT, "patched/android");
  await rm(output, { recursive: true, force: true });
  await mkdir(output, { recursive: true });

  const addresses = changeAddresses(options.server);
  const change: Change = async (name, read) => {
    if (SIGNATURE.test(name)) return "drop";
    if (name === "AndroidManifest.xml") return changeManifest(await read());
    if (name === CODE) {
      const code = changeCode(await read(), ANDROID_CODE, options);
      return options.hasTestTools ? loadMod(code) : code;
    }
    return "keep";
  };
  const changeGame: Change = async (name, read) => {
    if (!FOLDERS_WITH_ADDRESSES.some((start) => name.startsWith(start))) return change(name, read);
    const data = await read();
    const isChanged = addresses.change(data);
    if (name === BOOT_CONFIG) return renewBuildDate(data);
    return isChanged ? data : "keep";
  };
  for (const name of await readdir(folder)) {
    const source = join(folder, name);
    const signed = join(output, name);
    const unsigned = `${signed}.unsigned`;
    const hasCode = await withZip(source, async (zip) => zip.has(CODE));
    await changeZip(
      source,
      unsigned,
      (await isGame(source)) ? changeGame : change,
      hasCode && options.hasTestTools ? [await buildMod()] : [],
    );
    // Every package must carry the same signature or Android refuses the install
    await sign(unsigned, signed, tools);
    console.warn(relative(REPOSITORY, join(output, basename(signed))));
  }
  addresses.finish();
};

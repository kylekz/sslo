/** Drives the game in the Android emulator called sslo. */
import { join } from "node:path";
import { ANDROID_HOME } from "./android-tools.ts";
import { OUTPUT } from "./folders.ts";

const GAME = "com.dalcomsoft.sslo";
export const ADB = join(ANDROID_HOME, "platform-tools/adb");
/** Screenshots are 1000 pixels wide, and the screen has 2400. */
const SCREENSHOT_WIDTH = 1000;
const SCALE = 2400 / SCREENSHOT_WIDTH;

const adb = (...args: ReadonlyArray<string>) => Bun.$`${ADB} ${args}`;

/** Granting these up front keeps the system dialogs from covering the game. */
const grant = async (): Promise<void> => {
  for (const permission of [
    "POST_NOTIFICATIONS",
    "READ_PHONE_STATE",
    "READ_MEDIA_IMAGES",
    "READ_MEDIA_VIDEO",
    "READ_MEDIA_AUDIO",
  ])
    await adb("shell", "pm", "grant", GAME, `android.permission.${permission}`);
};

/** Only root may use the touch screen directly. The connection breaks for a moment, unless it is root already. */
export const becomeRoot = async (): Promise<void> => {
  await adb("root").quiet();
  await adb("wait-for-device");
};

export const boot = async (): Promise<void> => {
  const emulator = join(ANDROID_HOME, "emulator/emulator");
  Bun.spawn([emulator, "-avd", "sslo", "-no-snapshot-save", "-no-boot-anim"], {
    stdio: ["ignore", "ignore", "ignore"],
    detached: true,
  }).unref();
  await adb("wait-for-device");
  while ((await adb("shell", "getprop", "sys.boot_completed").quiet().text()).trim() !== "1")
    await Bun.sleep(1000);
};

export const turnOff = async (): Promise<void> => {
  await adb("emu", "kill");
};

export const install = async (): Promise<void> => {
  const folder = join(OUTPUT, "patched/android");
  const packages = await Array.fromAsync(
    new Bun.Glob("*.apk").scan({ cwd: folder, absolute: true }),
  ).catch(() => []);
  if (packages.length === 0) throw new Error(`There is no game in ${folder}. Build it first`);
  await adb("install-multiple", "-r", ...packages);
  await grant();
};

export const start = async (): Promise<void> => {
  await adb("logcat", "-c");
  await adb("shell", "monkey", "-p", GAME, "-c", "android.intent.category.LAUNCHER", "1").quiet();
};

/** The game only remembers which files it has when it goes to the background. Otherwise it may keep outdated ones. */
export const stop = async (): Promise<void> => {
  await adb("shell", "input", "keyevent", "KEYCODE_HOME");
  await Bun.sleep(1000);
  await adb("shell", "am", "force-stop", GAME);
};

/** Like a new phone: no account and no downloads. */
export const reset = async (): Promise<void> => {
  await adb("shell", "pm", "clear", GAME);
  await grant();
};

export const takeScreenshot = async (file: string): Promise<void> => {
  await Bun.write(file, await adb("exec-out", "screencap", "-p").quiet().arrayBuffer());
  await Bun.$`sips -Z ${SCREENSHOT_WIDTH} ${file}`.quiet();
};

/** In the coordinates of a screenshot. */
export const tap = async (x: number, y: number): Promise<void> => {
  await adb("shell", "input", "tap", `${Math.round(x * SCALE)}`, `${Math.round(y * SCALE)}`);
};

/** Writes into the field that was tapped before, and closes the keyboard. */
export const type = async (text: string): Promise<void> => {
  await adb("shell", "input", "text", text);
  await Bun.sleep(500);
  await adb("shell", "input", "keyevent", "KEYCODE_ENTER");
};

const PREFIX = /^.\/[A-Za-z]+ *\( *\d+\): ?/;
/** Empty lines, and where in the code a message came from. */
const NOISE = /^$|^[\w.<>`]+:[\w.<>`|]+\(|AVProVideo/;

/** What the game printed since it was started, with its errors. */
export const readLog = async (): Promise<string> => {
  const filters = ["Unity:V", "AndroidRuntime:E", "DEBUG:F", "libc:F"];
  const lines = (
    await adb("logcat", "-d", "-v", "brief", "-s", ...filters)
      .quiet()
      .text()
  )
    .split("\n")
    .map((line) => line.replace(PREFIX, ""));
  return lines.filter((line) => !NOISE.test(line)).join("\n");
};

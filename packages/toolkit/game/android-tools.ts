import { homedir } from "node:os";
import { join } from "node:path";

/** Where Homebrew and Android Studio put them on a Mac, unless the environment says something else. */
export const JAVA_HOME =
  process.env.JAVA_HOME ?? "/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home";
export const ANDROID_HOME = process.env.ANDROID_HOME ?? join(homedir(), "Library/Android/sdk");

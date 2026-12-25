/** Points the game at another server. Both patchers use this. */
import { BUILD_DATE } from "./packages.ts";

/** This computer, as the Android emulator and the iPhone simulator know it. */
export const EMULATOR_SERVER = "http://10.0.2.2:8080";
export const SIMULATOR_SERVER = "http://127.0.0.1:8080";

/** Original address -> path on the replacement server. */
const SERVED = new Map([
  ["https://s3.ap-northeast-2.amazonaws.com/superstar-loona/version/", "/version/"],
  ["https://d3exy8s96shf22.cloudfront.net/", "/cdn/"],
  ["http://d3exy8s96shf22.cloudfront.net/", "/cdn/"],
  ["https://sslo-login.dalcomsoft.net/", "/queue/"],
  ["https://oauth.dalcomsoft.net/v1/", "/id/"],
  // Terms, privacy policy and a sign-up form
  ["https://account.dalcomsoft.com/", "/p/"],
  ["https://{0}account.dalcomsoft.com/", "/p/"],
]);

/** Dalcomsoft's live services. The revived game must never contact them. */
const BLOCKED = [
  "https://fb.dalcomsoft.net/",
  "https://failedsong.dalcomsoft.net/",
  "https://oauth-dev.dalcomsoft.net/",
  // Emblems of their other games, which the first start would load for its loading animation
  "http://d13i7sjdvvio90.cloudfront.net/",
];

/** Nothing uses this any more, see code.ts. */
const SUPPORT = "support.superstar.loona@dalcomsoft.com";

/** The settings of Unity's own cloud services begin with a switch for all of them, and then the address for reports. */
const REPORTS = "\u002B\0\0\0https://api.uca.cloud.unity3d.com/v1/events";

/** Unity stores string lengths, so every new address must be exactly as long as the old one. */
const pad = (original: string, start: string, end: string): string => {
  const padding = original.length - start.length - end.length;
  if (padding < 0) throw new Error(`${start} is ${-padding} characters too long`);
  return `${start}${"_".repeat(padding)}${end}`;
};

const replacementsFor = (server: string): ReadonlyMap<string, string> =>
  new Map([
    ...[...SERVED].map(
      ([original, path]) =>
        [
          original,
          pad(original, `${server.replace(/\/+$/, "")}${path.slice(0, -1)}`, "/"),
        ] as const,
    ),
    // The .invalid domain is reserved, so these can never resolve
    ...BLOCKED.map((original) => [original, pad(original, "https://", ".invalid/")] as const),
    [SUPPORT, pad(SUPPORT, "nobody@", ".invalid")],
    [`\u0001\0\0\0${REPORTS}`, `\0\0\0\0${REPORTS}`],
  ]);

const replaceAll = (data: Buffer, original: Buffer, replacement: Buffer): boolean => {
  let isFound = false;
  for (
    let at = data.indexOf(original);
    at >= 0;
    at = data.indexOf(original, at + original.length)
  ) {
    replacement.copy(data, at);
    isFound = true;
  }
  return isFound;
};

/** Changes the addresses in one file after the other, and remembers which it has not seen anywhere. */
export const changeAddresses = (server: string) => {
  const replacements = [...replacementsFor(server)].map(([original, replacement]) => ({
    original: Buffer.from(original, "latin1"),
    replacement: Buffer.from(replacement, "latin1"),
  }));
  const unseen = new Set(replacements);
  return {
    /** Returns whether it changed anything in the data. */
    change: (data: Buffer): boolean => {
      const found = replacements.filter(({ original, replacement }) =>
        replaceAll(data, original, replacement),
      );
      for (const replacement of found) unseen.delete(replacement);
      return found.length > 0;
    },
    finish: (): void => {
      const addresses = [...unseen].map(({ original }) => original.toString("latin1"));
      if (addresses.length > 0)
        throw new Error(`Addresses not found, is this version 3.12.4? ${addresses.join(", ")}`);
    },
  };
};

/**
 * Android copies the game's text data to storage on first launch, and only does it again when this date changes. With
 * the original date, an updated game keeps using old addresses, including Dalcomsoft's live servers.
 */
export const renewBuildDate = (settings: Buffer): Buffer => {
  const text = settings.toString("latin1");
  if (text.split(BUILD_DATE).length !== 2)
    throw new Error("The build date is not where it should be. Is this version 3.12.4?");
  const now = `${Date.now()}`.padEnd(18, "0");
  return Buffer.from(text.replace(BUILD_DATE, `buildDate=${now}`), "latin1");
};

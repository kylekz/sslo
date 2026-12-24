/** Leaves the ads and trackers out of Android's list of what belongs to the app, which is a binary form of XML. */

/** Android starts the providers in this list with the app, before any code of the game runs. The rest belongs to them. */
const UNWANTED = [
  "adpopcorn_",
  "applovin.",
  "com.adxcorp.",
  "com.applovin.",
  "com.bytedance.",
  "com.dalcomsoft.fcm.",
  "com.facebook.",
  "com.fyber.",
  "com.gomfactory.",
  "com.google.android.datatransport.",
  "com.google.android.gms.ads.",
  "com.google.android.gms.measurement.",
  "com.google.android.gms.messaging.",
  "com.google.firebase.",
  "com.google.unity.ads.",
  "com.igaworks.",
  "com.kakao.",
  "com.mbridge.",
  "com.tapjoy.",
  "com.unity3d.services.",
  "firebase_",
  // Permissions for the advertising ID, for where the game was installed from, and for push messages
  "android.permission.ACCESS_ADSERVICES_",
  "com.dalcomsoft.sslo.permission.C2D_MESSAGE",
  "com.google.android.c2dm.",
  "com.google.android.finsky.",
  "com.google.android.gms.permission.AD_ID",
];
const KEPT = new Set([
  // The game's own window, despite its name
  "com.google.firebase.MessagingUnityPlayerActivity",
  // Apps to share pictures with
  "com.instagram.android",
  "com.twitter.android",
]);

/** Elements that can go one by one. Others belong to the one around them, such as the action of an intent. */
const REMOVABLE = new Set([
  "activity",
  "meta-data",
  "permission",
  "provider",
  "receiver",
  "service",
  "uses-permission",
]);

const STRING_POOL = 0x0001;
const START_ELEMENT = 0x0102;
const END_ELEMENT = 0x0103;
const UTF8 = 1 << 8;

const readStrings = (pool: Buffer): ReadonlyArray<string> => {
  const isUtf8 = (pool.readUInt32LE(16) & UTF8) !== 0;
  const start = pool.readUInt32LE(20);
  return Array.from({ length: pool.readUInt32LE(8) }, (_, index) => {
    let at = start + pool.readUInt32LE(28 + index * 4);
    if (!isUtf8) return pool.toString("utf16le", at + 2, at + 2 + pool.readUInt16LE(at) * 2);
    // Two lengths, in characters and in bytes, each with one byte or two
    for (let lengths = 0; lengths < 2; lengths++) at += pool.readUInt8(at) & 0x80 ? 2 : 1;
    return pool.toString("utf8", at, pool.indexOf(0, at));
  });
};

const isUnwanted = (element: Buffer, strings: ReadonlyArray<string>): boolean => {
  const tag = strings[element.readInt32LE(20)] ?? "";
  const [start, size, count] = [24, 26, 28].map((position) => element.readUInt16LE(position));
  if (start === undefined || size === undefined || count === undefined) return false;
  const attributes = Array.from({ length: count }, (_, index) => 16 + start + index * size);
  const name = attributes
    .filter((at) => strings[element.readInt32LE(at + 4)] === "name")
    .flatMap((at) => strings[element.readInt32LE(at + 8)] ?? [])[0];
  if (name === undefined || KEPT.has(name)) return false;
  // Ad networks look for 160 other apps, such as banks, to find out about the player
  if (tag === "package") return true;
  return REMOVABLE.has(tag) && UNWANTED.some((start) => name.startsWith(start));
};

/** Leaves out elements by their android:name. The file is a list of chunks, with the text of all of them in the first. */
export const changeManifest = (manifest: Buffer): Buffer => {
  const headerSize = manifest.readUInt16LE(2);
  const kept: Array<Buffer> = [];
  let strings: ReadonlyArray<string> = [];
  let depth = 0;
  for (let at = headerSize; at < manifest.length;) {
    const kind = manifest.readUInt16LE(at);
    const chunk = manifest.subarray(at, at + manifest.readUInt32LE(at + 4));
    at += chunk.length;
    if (kind === STRING_POOL) strings = readStrings(chunk);
    if (kind === START_ELEMENT && (depth > 0 || isUnwanted(chunk, strings))) depth++;
    if (depth === 0) kept.push(chunk);
    if (kind === END_ELEMENT && depth > 0) depth--;
  }
  const changed = Buffer.concat([manifest.subarray(0, headerSize), ...kept]);
  changed.writeUInt32LE(changed.length, 4);
  return changed;
};

import { expect, test } from "bun:test";
import { decrypt, encrypt } from "./cipher";

const KEY = "0123456789abcdef0123456789abcdef";
const IV = "ABCDEFGHIJKLMNOP";

test("decrypt reverses encrypt", () => {
  const text = JSON.stringify({ clazz: "Account", method: "login", paramz: ["이달의 소녀"] });
  expect(decrypt(KEY, IV, encrypt(KEY, IV, text))).toBe(text);
});

import { createCipheriv, createDecipheriv } from "node:crypto";

const ALGORITHM = "aes-256-cbc";

/** The game sends its IV as 16 plain letters in a header and uses the same one to read the reply. */
export function decrypt(key: string, iv: string, body: string): string {
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  return decipher.update(body, "base64", "utf8") + decipher.final("utf8");
}

export function encrypt(key: string, iv: string, text: string): string {
  const cipher = createCipheriv(ALGORITHM, key, iv);
  return cipher.update(text, "utf8", "base64") + cipher.final("base64");
}

import { Layer } from "effect";
import { Kdf, Password } from "effect/crypto";
import { Attempts } from "./Attempts.ts";
import { Credentials } from "./Credentials.ts";
import { Tokens } from "./Tokens.ts";

/** Slow on purpose, so a stolen database does not give away the passwords. Tests use a fast one. */
export const PasswordHashing = Password.layer({ algorithm: Kdf.argon2id() });

/** Checks usernames and passwords, for the game and the admin panel alike. */
export const AuthLayer = Credentials.layer.pipe(
  Layer.provideMerge(Layer.mergeAll(Attempts.layer, Tokens.layer)),
);

import { Context, Effect, Layer } from "effect";
import { Digest, SecureRandom } from "effect/crypto";
import { Base64Url } from "effect/encoding";

/** 256 bits, so tokens cannot be guessed and a plain hash is enough to store them safely. */
const TOKEN_BYTES = 32;

/** Bearer secrets. Only the hash is ever stored, so a leaked database does not let anyone log in. */
export class Tokens extends Context.Service<
  Tokens,
  {
    readonly generate: Effect.Effect<{ readonly token: string; readonly hash: string }>;
    readonly hash: (token: string) => Effect.Effect<string>;
  }
>()("@sslo/server/Tokens") {
  static readonly layer = Layer.effect(
    Tokens,
    Effect.gen(function* () {
      const random = yield* SecureRandom.SecureRandom;
      const digest = yield* Digest.Digest;
      const hash = (token: string) =>
        digest.digestHex(Digest.sha256, new TextEncoder().encode(token));
      const generate = Effect.gen(function* () {
        const token = Base64Url.encode(yield* random.randomBytes(TOKEN_BYTES));
        return { token, hash: yield* hash(token) };
      });
      return Tokens.of({ generate, hash });
    }),
  );
}

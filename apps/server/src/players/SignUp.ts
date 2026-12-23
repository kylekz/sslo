import { eq } from "drizzle-orm";
import { Context, Effect, Layer, Schema } from "effect";
import { Cards } from "../cards/Cards.ts";
import { GRADE } from "../cards/grades.ts";
import { Database } from "../db/Database.ts";
import { players } from "../db/schema.ts";
import { Wallet } from "../economy/Wallet.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import { Players } from "./Players.ts";

/** One card of each LOONA member from the Hi High theme, enough to play a whole group's songs. */
const STARTER_DECK = Array.from({ length: 11 }, (_, index) => ({ cardCode: 1001 + index, grade: GRADE.C, level: 1 }));

/** What the original gave is not known. This buys one of the largest premium packs and ten normal cards. */
const STARTER_FUNDS = [
  { currency: "diamond", amount: 300 },
  { currency: "rhythm_point", amount: 10_000 },
  { currency: "headphone", amount: 20 },
] as const;

const Nickname = Schema.Trim.check(Schema.isBetweenCodePoints(2, 12), Schema.isPattern(/^[\p{L}\p{N}]+$/u));

/** Allows letters and digits of any alphabet. The client applies its own list of characters and blocked words. */
const checkNickname = (nickname: string) =>
  Effect.mapError(
    Schema.decodeUnknownEffect(Nickname)(nickname),
    () => new GameError({ code: GameCode.NicknameNotAllowed, reason: "nickname has the wrong length or characters" }),
  );

const make = Effect.gen(function* () {
  const { db, transaction } = yield* Database;
  const accounts = yield* Players;
  const cards = yield* Cards;
  const wallet = yield* Wallet;

  /** Names a new account and gives it its first cards. The row lock makes sure it only happens once. */
  const finish = Effect.fn("SignUp.finish")(function* (playerId: number, wanted: string, language: number) {
    const nickname = yield* checkNickname(wanted);
    yield* transaction(
      Effect.gen(function* () {
        const [player] = yield* db.select().from(players).where(eq(players.id, playerId)).for("update").pipe(Effect.orDie);
        // The client repeats the request if the first reply got lost
        if (player?.nickname === nickname) return;
        if (player?.nickname !== null) {
          return yield* new GameError({ code: GameCode.Generic, reason: "the account already has a nickname" });
        }
        yield* accounts.setNickname(playerId, nickname);
        yield* accounts.setLanguage(playerId, language);
        yield* cards.create(playerId, STARTER_DECK, true);
        yield* Effect.forEach(STARTER_FUNDS, ({ currency, amount }) => wallet.grant(playerId, currency, amount, "starter"));
      }),
    );
  });

  return { finish };
});

export class SignUp extends Context.Service<SignUp, Effect.Success<typeof make>>()("@sslo/server/players/SignUp") {
  static readonly layer = Layer.effect(SignUp, make);
}

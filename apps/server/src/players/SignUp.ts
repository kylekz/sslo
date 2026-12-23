import { firstRegularCards } from "@sslo/content/catalog";
import { Context, Effect, Layer } from "effect";
import { Cards } from "../cards/Cards.ts";
import { GRADE } from "../cards/grades.ts";
import { LiveContent } from "../content/LiveContent.ts";
import { Wallet } from "../economy/Wallet.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import { type Player, Players } from "./Players.ts";
import { WordFilter } from "./WordFilter.ts";

/** New players get a card of each member of [+ +], enough to play all songs of the group. */
const STARTER_GROUP = 1001;

/** What the original gave is not known. This buys one of the largest premium packs and ten normal cards. */
const STARTER_FUNDS = [
  { currency: "diamond", amount: 300 },
  { currency: "rhythm_point", amount: 10_000 },
  { currency: "headphone", amount: 20 },
] as const;

const make = Effect.gen(function* () {
  const accounts = yield* Players;
  const cards = yield* Cards;
  const wallet = yield* Wallet;
  const words = yield* WordFilter;
  const live = yield* LiveContent;

  /** Names a new account and gives it its first cards. Callers must hold the player's row, so it only happens once. */
  const finish = Effect.fn("SignUp.finish")(function* (
    player: Player,
    nickname: string,
    language: number,
  ) {
    // The client repeats the request if the first reply got lost
    if (player.nickname === nickname) return;
    if (player.nickname !== null) {
      return yield* new GameError({
        code: GameCode.Generic,
        reason: "the account already has a nickname",
      });
    }
    yield* words.checkNickname(nickname);
    yield* accounts.setNickname(player.id, nickname);
    yield* accounts.setLanguage(player.id, language);
    const { catalog } = yield* live.current;
    const members = catalog.groups.find(({ code }) => code === STARTER_GROUP)?.members ?? [];
    const cardCodes = firstRegularCards(catalog.releases);
    const deck = members.flatMap(({ code }) => {
      const cardCode = cardCodes.get(code);
      return cardCode === undefined ? [] : [{ cardCode, grade: GRADE.C, level: 1 }];
    });
    yield* cards.create(player.id, deck, true);
    yield* Effect.forEach(STARTER_FUNDS, ({ currency, amount }) =>
      wallet.grant(player.id, currency, amount, "starter"),
    );
  });

  return { finish };
});

export class SignUp extends Context.Service<SignUp, Effect.Success<typeof make>>()(
  "@sslo/server/players/SignUp",
) {
  static readonly layer = Layer.effect(SignUp, make);
}

import { Context, Effect, Layer } from "effect";
import { Catalog } from "../catalog/Catalog.ts";
import { GameCode, GameError } from "../game/GameError.ts";

const NICKNAME_LENGTH = { min: 2, max: 12 };
const STATUS_LENGTH = { min: 1, max: 40 };

const make = Effect.gen(function* () {
  const { blockedWords, nicknameCharacters } = yield* Catalog;
  const blocked = Array.from(blockedWords.values(), ({ keyword }) => keyword.toLowerCase());
  const allowed = Array.from(nicknameCharacters.values(), ({ min, max }) => ({
    min: Number(min),
    max: Number(max),
  }));

  /** The game draws tags such as <size=99> as formatting, which would let a name cover other players' screens. */
  const isClean = (text: string) =>
    !/[<>]/.test(text) && !blocked.some((word) => text.toLowerCase().includes(word));

  const isAllowed = (character: string) => {
    const code = character.codePointAt(0) ?? 0;
    return character !== " " && allowed.some(({ min, max }) => code >= min && code <= max);
  };

  const fits = (text: string, { min, max }: typeof NICKNAME_LENGTH) =>
    text.length >= min && text.length <= max;

  /** The client applies the same lists, so only a modified one gets refused here. */
  const checkNickname = (nickname: string) =>
    fits(nickname, NICKNAME_LENGTH) && Array.from(nickname).every(isAllowed) && isClean(nickname)
      ? Effect.void
      : Effect.fail(
          new GameError({ code: GameCode.NicknameNotAllowed, reason: "nickname is not allowed" }),
        );

  const checkStatus = (text: string) =>
    fits(text, STATUS_LENGTH) && isClean(text)
      ? Effect.void
      : Effect.fail(
          new GameError({
            code: GameCode.MessageNotAllowed,
            reason: "status message is not allowed",
          }),
        );

  return { checkNickname, checkStatus };
});

/** What players may write where others can read it. */
export class WordFilter extends Context.Service<WordFilter, Effect.Success<typeof make>>()(
  "@sslo/server/players/WordFilter",
) {
  static readonly layer = Layer.effect(WordFilter, make);
}

import { Context, Effect, Layer } from "effect";
import { type Card, Cards } from "../cards/Cards.ts";
import { Catalog } from "../catalog/Catalog.ts";
import { LiveContent } from "../content/LiveContent.ts";
import { Wallet } from "../economy/Wallet.ts";
import { GameCode, GameError, refuse } from "../game/GameError.ts";
import { type Player, Players } from "../players/Players.ts";
import { WordFilter } from "../players/WordFilter.ts";
import { Collectibles } from "./Collectibles.ts";

/** The game's own limit for the slideshow in the lobby. */
const MAX_EQUIPPED_BACKGROUNDS = 11;

const NICKNAME_PRICE = 50;

/** The client's numbers for the parts of a profile. */
const ProfilePart = {
  TopColor: 0,
  BottomColor: 1,
  Card: 2,
  Theme: 3,
  Background: 4,
  Status: 5,
} as const;

const NOTHING = -1;

/** Lower-case hexadecimal, or empty for a colour that was never chosen. */
const COLOR = /^([0-9a-f]{6})?$/;

const make = Effect.gen(function* () {
  const catalog = yield* Catalog;
  const cards = yield* Cards;
  const accounts = yield* Players;
  const words = yield* WordFilter;
  const wallet = yield* Wallet;
  const collectibles = yield* Collectibles;
  const live = yield* LiveContent;

  /** Every wallpaper the player can use: the ones that are free, and their own. */
  const backgrounds = Effect.fn("Profile.backgrounds")(function* (playerId: number) {
    const { wallpapers } = (yield* live.atLogin).catalog;
    const owned = yield* collectibles.list(playerId, "background");
    return new Set([
      ...wallpapers.flatMap(({ code, access }) => (access.kind === "free" ? [code] : [])),
      ...owned.map(({ code }) => code),
    ]);
  });

  /** The pictures the player got with a set. The game knows by itself which ones are free. */
  const pictures = Effect.fn("Profile.pictures")((playerId: number) =>
    Effect.map(collectibles.list(playerId, "profile_picture"), (owned) =>
      owned.map(({ code }) => code),
    ),
  );

  /** The spelling of the first key is the client's own. */
  const cardView = (card: Card) => ({
    cardObejctID: card.id,
    cardID: card.cardCode,
    cardGrade: card.grade,
    cardLevel: card.level,
  });

  const view = Effect.fn("Profile.view")(function* (player: Player) {
    const owned = yield* cards.list(player.id);
    const favorite = owned.find((card) => card.id === player.favoriteCardId);
    const best = new Map<number, Card>();
    for (const card of owned) {
      const { artistID = 0, theme } = catalog.cards.get(card.cardCode) ?? {};
      const known = best.get(artistID);
      const isBetter =
        known === undefined ||
        card.grade > known.grade ||
        (card.grade === known.grade && card.level > known.level);
      if (theme === player.favoriteTheme && isBetter) best.set(artistID, card);
    }
    return {
      uiColorTop: player.profileColorTop,
      uiColorBottom: player.profileColorBottom,
      repCardInfo: favorite ? cardView(favorite) : null,
      repThemeCode: player.favoriteTheme,
      repThemeCardList: Array.from(best.values(), cardView),
      repLobbyBgCode: player.favoriteBackground,
      stateMsg: player.statusMessage,
    };
  });

  const change = Effect.fn("Profile.change")(function* (
    player: Player,
    part: number,
    value: number,
    text: string | null,
  ) {
    const chosen = value === NOTHING ? null : value;
    switch (part) {
      case ProfilePart.TopColor:
      case ProfilePart.BottomColor: {
        if (text === null || !COLOR.test(text)) return yield* refuse("not a colour");
        const color = text === "" ? null : text;
        return yield* accounts.update(
          player.id,
          part === ProfilePart.TopColor
            ? { profileColorTop: color }
            : { profileColorBottom: color },
        );
      }
      case ProfilePart.Card: {
        if (chosen !== null) {
          const [card] = yield* cards.find(player.id, [chosen]);
          if (card === undefined || cards.isPowerUp(card.cardCode))
            return yield* refuse("this card cannot be shown");
        }
        return yield* accounts.update(player.id, { favoriteCardId: chosen });
      }
      case ProfilePart.Theme:
        if (chosen !== null && !catalog.themes.has(chosen)) return yield* refuse("unknown theme");
        return yield* accounts.update(player.id, { favoriteTheme: chosen });
      case ProfilePart.Background:
        if (chosen !== null && !(yield* backgrounds(player.id)).has(chosen))
          return yield* refuse("the player does not own this wallpaper");
        return yield* accounts.update(player.id, { favoriteBackground: chosen });
      case ProfilePart.Status:
        yield* words.checkStatus(text ?? "");
        return yield* accounts.update(player.id, { statusMessage: text });
      default:
        return yield* refuse(`unknown profile part ${part}`);
    }
  });

  const rename = Effect.fn("Profile.rename")(function* (player: Player, nickname: string) {
    // The client repeats the request if the first reply got lost
    if (player.nickname === nickname) return;
    yield* words.checkNickname(nickname);
    yield* wallet.charge(player, "diamond", NICKNAME_PRICE, "nickname");
    yield* accounts.setNickname(player.id, nickname);
  });

  const setPicture = Effect.fn("Profile.setPicture")(function* (player: Player, code: number) {
    const isFree = catalog.profilePictures.get(code)?.eventType === 0;
    if (!isFree && !(yield* pictures(player.id)).includes(code))
      return yield* refuse("the player does not own this picture");
    yield* accounts.update(player.id, { profilePicture: code });
  });

  const setBackgrounds = Effect.fn("Profile.setBackgrounds")(function* (
    player: Player,
    codes: ReadonlyArray<number>,
  ) {
    const usable = yield* backgrounds(player.id);
    if (!codes.every((code) => usable.has(code)))
      return yield* refuse("the player does not own this wallpaper");
    if (codes.length > MAX_EQUIPPED_BACKGROUNDS) {
      return yield* new GameError({
        code: GameCode.TooManyBackgrounds,
        reason: `${codes.length} wallpapers do not fit into the slideshow`,
      });
    }
    yield* accounts.update(player.id, { equippedBackgrounds: [...codes] });
  });

  return { view, change, rename, backgrounds, pictures, setPicture, setBackgrounds };
});

export class Profile extends Context.Service<Profile, Effect.Success<typeof make>>()(
  "@sslo/server/profile/Profile",
) {
  static readonly layer = Layer.effect(Profile, make);
}

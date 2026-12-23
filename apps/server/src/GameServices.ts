import { Layer } from "effect";
import { CardBook } from "./cards/CardBook.ts";
import { CardPacks } from "./cards/CardPacks.ts";
import { Cards } from "./cards/Cards.ts";
import { Inventory } from "./cards/Inventory.ts";
import { Upgrades } from "./cards/Upgrades.ts";
import { Dice } from "./Dice.ts";
import { Wallet } from "./economy/Wallet.ts";
import { Memberships } from "./identity/Memberships.ts";
import { Players } from "./players/Players.ts";
import { Sessions } from "./players/Sessions.ts";
import { SignUp } from "./players/SignUp.ts";
import { Favorites } from "./songs/Favorites.ts";
import { Songs } from "./songs/Songs.ts";

/** The rules of the game, from the services that use the most others down to the ones that only need the database. */
export const GameServices = Layer.mergeAll(CardPacks.layer, Inventory.layer, SignUp.layer, Songs.layer, Upgrades.layer).pipe(
  Layer.provideMerge(Cards.layer),
  Layer.provideMerge(CardBook.layer),
  Layer.provideMerge(
    Layer.mergeAll(Dice.layer, Favorites.layer, Memberships.layer, Players.layer, Sessions.layer, Wallet.layer),
  ),
);

import { cardCalls } from "./cards/CardCalls.ts";
import type { CardBook } from "./cards/CardBook.ts";
import type { CardPacks } from "./cards/CardPacks.ts";
import type { Cards } from "./cards/Cards.ts";
import type { Inventory } from "./cards/Inventory.ts";
import type { Upgrades } from "./cards/Upgrades.ts";
import type { Catalog } from "./catalog/Catalog.ts";
import type { Database } from "./db/Database.ts";
import type { Wallet } from "./economy/Wallet.ts";
import type { GameCall } from "./game/GameCall.ts";
import { platformCalls } from "./game/PlatformCalls.ts";
import type { Content } from "./http/Content.ts";
import type { Memberships } from "./identity/Memberships.ts";
import { accountCalls } from "./players/AccountCalls.ts";
import type { Players } from "./players/Players.ts";
import type { Sessions } from "./players/Sessions.ts";
import type { SignUp } from "./players/SignUp.ts";
import type { Favorites } from "./songs/Favorites.ts";
import { songCalls } from "./songs/SongCalls.ts";
import type { Songs } from "./songs/Songs.ts";

type Services =
  | CardBook
  | CardPacks
  | Cards
  | Catalog
  | Content
  | Database
  | Favorites
  | Inventory
  | Memberships
  | Players
  | Sessions
  | SignUp
  | Songs
  | Upgrades
  | Wallet;

/** Everything the game can ask for. */
export const gameCalls: ReadonlyArray<GameCall<Services>> = [
  ...platformCalls,
  ...accountCalls,
  ...cardCalls,
  ...songCalls,
];

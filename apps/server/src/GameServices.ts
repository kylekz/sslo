import { Layer } from "effect";
import { Attendance } from "./attendance/Attendance.ts";
import { Calendars } from "./attendance/Calendars.ts";
import { CardBook } from "./cards/CardBook.ts";
import { CardPacks } from "./cards/CardPacks.ts";
import { Cards } from "./cards/Cards.ts";
import { Inventory } from "./cards/Inventory.ts";
import { Upgrades } from "./cards/Upgrades.ts";
import { LiveContent } from "./content/LiveContent.ts";
import { Dice } from "./Dice.ts";
import { Rewards } from "./economy/Rewards.ts";
import { Wallet } from "./economy/Wallet.ts";
import { Collecting } from "./events/Collecting.ts";
import { Memberships } from "./identity/Memberships.ts";
import { League } from "./league/League.ts";
import { Mailbox } from "./mail/Mailbox.ts";
import { Missions } from "./missions/Missions.ts";
import { News } from "./news/News.ts";
import { StarPasses } from "./passes/StarPasses.ts";
import { UntakenRewards } from "./passes/UntakenRewards.ts";
import { AccountLinks } from "./players/AccountLinks.ts";
import { Players } from "./players/Players.ts";
import { Sessions } from "./players/Sessions.ts";
import { SignUp } from "./players/SignUp.ts";
import { WordFilter } from "./players/WordFilter.ts";
import { Collectibles } from "./profile/Collectibles.ts";
import { Profile } from "./profile/Profile.ts";
import { Statistics } from "./profile/Statistics.ts";
import { Bundles } from "./shop/Bundles.ts";
import { Shop } from "./shop/Shop.ts";
import { Favorites } from "./songs/Favorites.ts";
import { RecordRewards } from "./songs/RecordRewards.ts";
import { Songs } from "./songs/Songs.ts";
import { WorldRecords } from "./songs/WorldRecords.ts";

/** The rules of the game. Each group of services only uses the groups below it. */
export const GameServicesLive = Layer.mergeAll(
  AccountLinks.layer,
  Attendance.layer,
  Bundles.layer,
  Calendars.layer,
  Collecting.layer,
  Inventory.layer,
  League.layer,
  News.layer,
  StarPasses.layer,
  Profile.layer,
  Shop.layer,
  SignUp.layer,
  RecordRewards.layer,
  Songs.layer,
  Statistics.layer,
  UntakenRewards.layer,
  Upgrades.layer,
).pipe(
  Layer.provideMerge(Layer.mergeAll(Missions.layer, WorldRecords.layer)),
  Layer.provideMerge(Rewards.layer),
  Layer.provideMerge(CardPacks.layer),
  Layer.provideMerge(Cards.layer),
  Layer.provideMerge(CardBook.layer),
  Layer.provideMerge(
    Layer.mergeAll(
      Collectibles.layer,
      Dice.layer,
      Favorites.layer,
      LiveContent.layer,
      Mailbox.layer,
      Memberships.layer,
      Players.layer,
      Sessions.layer,
      Wallet.layer,
      WordFilter.layer,
    ),
  ),
);

export type GameServices = Layer.Success<typeof GameServicesLive>;

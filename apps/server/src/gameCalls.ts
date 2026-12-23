import type { Database } from "@sslo/database/Database";
import { attendanceCalls } from "./attendance/AttendanceCalls.ts";
import { cardCalls } from "./cards/CardCalls.ts";
import type { Catalog } from "./catalog/Catalog.ts";
import type { LiveTables } from "./content/LiveTables.ts";
import type { GameCall } from "./game/GameCall.ts";
import { lobbyCalls } from "./game/LobbyCalls.ts";
import { platformCalls } from "./game/PlatformCalls.ts";
import type { Pushes } from "./game/Pushes.ts";
import type { GameServices } from "./GameServices.ts";
import { leagueCalls } from "./league/LeagueCalls.ts";
import { mailCalls } from "./mail/MailCalls.ts";
import { missionCalls } from "./missions/MissionCalls.ts";
import { accountCalls } from "./players/AccountCalls.ts";
import { profileCalls } from "./profile/ProfileCalls.ts";
import { shopCalls } from "./shop/ShopCalls.ts";
import { songCalls } from "./songs/SongCalls.ts";

type Services = Catalog | Database | GameServices | LiveTables;

/** Everything the game can ask for. */
export const gameCalls: ReadonlyArray<GameCall<Services | Pushes>> = [
  ...platformCalls,
  ...accountCalls,
  ...lobbyCalls,
  ...profileCalls,
  ...cardCalls,
  ...songCalls,
  ...shopCalls,
  ...mailCalls,
  ...missionCalls,
  ...attendanceCalls,
  ...leagueCalls,
];

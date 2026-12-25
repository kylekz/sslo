import type { AppConfig } from "./AppConfig.ts";
import { attendanceCalls } from "./attendance/AttendanceCalls.ts";
import { cardCalls } from "./cards/CardCalls.ts";
import type { LiveTables } from "./content/LiveTables.ts";
import { eventCalls } from "./events/EventCalls.ts";
import type { GameCall } from "./game/GameCall.ts";
import { lobbyCalls } from "./game/LobbyCalls.ts";
import { platformCalls } from "./game/PlatformCalls.ts";
import type { Pushes } from "./game/Pushes.ts";
import { testCalls } from "./game/TestCalls.ts";
import type { GameServices } from "./GameServices.ts";
import { leagueCalls } from "./league/LeagueCalls.ts";
import { mailCalls } from "./mail/MailCalls.ts";
import { missionCalls } from "./missions/MissionCalls.ts";
import { passCalls } from "./passes/PassCalls.ts";
import { accountCalls } from "./players/AccountCalls.ts";
import { profileCalls } from "./profile/ProfileCalls.ts";
import { shopCalls } from "./shop/ShopCalls.ts";
import { songCalls } from "./songs/SongCalls.ts";

/** Everything the game can ask for. */
export const gameCalls: ReadonlyArray<GameCall<AppConfig | GameServices | LiveTables | Pushes>> = [
  ...platformCalls,
  ...accountCalls,
  ...lobbyCalls,
  ...profileCalls,
  ...cardCalls,
  ...songCalls,
  ...shopCalls,
  ...mailCalls,
  ...missionCalls,
  ...passCalls,
  ...eventCalls,
  ...attendanceCalls,
  ...leagueCalls,
  ...testCalls,
];

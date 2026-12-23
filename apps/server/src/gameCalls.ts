import type { Database } from "./db/Database.ts";
import type { GameCall } from "./game/GameCall.ts";
import { platformCalls } from "./game/PlatformCalls.ts";
import type { Content } from "./http/Content.ts";
import type { Memberships } from "./identity/Memberships.ts";
import { accountCalls } from "./players/AccountCalls.ts";
import type { Players } from "./players/Players.ts";
import type { Sessions } from "./players/Sessions.ts";
import { songCalls } from "./songs/SongCalls.ts";
import type { Songs } from "./songs/Songs.ts";

type Services = Content | Database | Memberships | Players | Sessions | Songs;

/** Everything the game can ask for. */
export const gameCalls: ReadonlyArray<GameCall<Services>> = [...platformCalls, ...accountCalls, ...songCalls];

import type { GameCall } from "./game/GameCall.ts";
import { platformCalls } from "./game/PlatformCalls.ts";
import type { Content } from "./http/Content.ts";
import type { Memberships } from "./identity/Memberships.ts";
import { accountCalls } from "./players/AccountCalls.ts";
import type { Players } from "./players/Players.ts";
import type { Sessions } from "./players/Sessions.ts";

type Services = Content | Memberships | Players | Sessions;

/** Everything the game can ask for. */
export const gameCalls: ReadonlyArray<GameCall<Services>> = [...platformCalls, ...accountCalls];

import { BunCrypto, BunServices } from "@effect/platform-bun";
import { AdminSessions } from "@sslo/auth/AdminSessions";
import { CallerNetwork, clientAddress, networkOf, TrustedProxies } from "@sslo/auth/CallerNetwork";
import { AuthLayer, PasswordHashing } from "@sslo/auth/layer";
import { Database } from "@sslo/database/Database";
import { getRequestHeader } from "@tanstack/react-start/server";
import { Effect, Layer, ManagedRuntime } from "effect";
import { RateLimiter } from "effect/persistence";
import { ActivityLog } from "./activityLog.server";
import { CalendarLibrary } from "./calendarLibrary.server";
import { ContentEditor } from "./contentEditor.server";
import { Draft } from "./draft.server";
import { EdgeLibrary } from "./edgeLibrary.server";
import { EventLibrary } from "./eventLibrary.server";
import { GameTables } from "./gameTables.server";
import { Gifts } from "./gifts.server";
import { GroupLibrary } from "./groupLibrary.server";
import { MissionEventLibrary } from "./missionEventLibrary.server";
import { MissionLibrary } from "./missionLibrary.server";
import { NewsLibrary } from "./newsLibrary.server";
import { Pictures } from "./pictures.server";
import { PlayerDirectory } from "./playerDirectory.server";
import { SongFiles } from "./songFiles.server";
import { SongLibrary } from "./songLibrary.server";
import { StarPassLibrary } from "./starPassLibrary.server";
import { StoreLibrary } from "./storeLibrary.server";
import { ThemeLibrary } from "./themeLibrary.server";

const AppLayer = Layer.mergeAll(
  AdminSessions.layer,
  CalendarLibrary.layer,
  ContentEditor.layer,
  EdgeLibrary.layer,
  EventLibrary.layer,
  Gifts.layer,
  GroupLibrary.layer,
  MissionEventLibrary.layer,
  MissionLibrary.layer,
  PlayerDirectory.layer,
  SongLibrary.layer,
  StarPassLibrary.layer,
  StoreLibrary.layer,
  ThemeLibrary.layer,
).pipe(
  Layer.provideMerge(NewsLibrary.layer),
  Layer.provideMerge(Layer.mergeAll(Pictures.layer, SongFiles.layer)),
  Layer.provideMerge(Layer.mergeAll(AuthLayer, ActivityLog.layer, Draft.layer, GameTables.layer)),
  Layer.provideMerge(
    Layer.mergeAll(
      PasswordHashing,
      RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
    ),
  ),
  Layer.provideMerge(Layer.mergeAll(Database.layer, BunCrypto.layer, BunServices.layer)),
);

const runtime = ManagedRuntime.make(AppLayer);

// Without this, every edit while developing would leave its database connections open
import.meta.hot?.dispose(() => runtime.dispose());

export type PanelServices = ManagedRuntime.ManagedRuntime.Services<typeof runtime>;

/** The header main.ts writes the address of the other side into, which is the browser or a proxy. */
const ADDRESS_HEADER = "x-client-address";

const trustedProxies = Effect.runSync(TrustedProxies);

/** Runs an effect with the services of the app, for the request that is being answered. */
export const run = <A, E>(effect: Effect.Effect<A, E, PanelServices>): Promise<A> => {
  const peer = getRequestHeader(ADDRESS_HEADER);
  const network = peer
    ? networkOf(clientAddress(peer, getRequestHeader("x-forwarded-for"), trustedProxies))
    : "local";
  return runtime.runPromise(Effect.provideService(effect, CallerNetwork, network));
};

import { BunCrypto, BunServices } from "@effect/platform-bun";
import { AdminSessions } from "@sslo/auth/AdminSessions";
import { CallerNetwork, networkOf } from "@sslo/auth/CallerNetwork";
import { AuthLayer, PasswordHashing } from "@sslo/auth/layer";
import { Database } from "@sslo/database/Database";
import { getRequestHeader } from "@tanstack/react-start/server";
import { Effect, Layer, ManagedRuntime } from "effect";
import { RateLimiter } from "effect/persistence";
import { ActivityLog } from "./activityLog.server";
import { ContentEditor } from "./contentEditor.server";
import { GameTables } from "./gameTables.server";
import { Gifts } from "./gifts.server";
import { Pictures } from "./pictures.server";
import { PlayerDirectory } from "./playerDirectory.server";
import { ThemeLibrary } from "./themeLibrary.server";

const AppLayer = Layer.mergeAll(
  AdminSessions.layer,
  ContentEditor.layer,
  Gifts.layer,
  PlayerDirectory.layer,
  ThemeLibrary.layer.pipe(Layer.provide(Pictures.layer)),
).pipe(
  Layer.provideMerge(Layer.mergeAll(AuthLayer, ActivityLog.layer, GameTables.layer)),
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

/** The header main.ts writes the browser's address into. */
const ADDRESS_HEADER = "x-client-address";

/** Runs an effect with the services of the app, for the request that is being answered. */
export const run = <A, E>(
  effect: Effect.Effect<A, E, ManagedRuntime.ManagedRuntime.Services<typeof runtime>>,
): Promise<A> => {
  const address = getRequestHeader(ADDRESS_HEADER);
  return runtime.runPromise(
    Effect.provideService(effect, CallerNetwork, address ? networkOf(address) : "local"),
  );
};

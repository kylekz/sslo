import { Context } from "effect";

/** Who makes a call. Services need it to know which publication their game has. */
export class CurrentPlayer extends Context.Service<
  CurrentPlayer,
  { readonly id: number; readonly loggedInAt: Date }
>()("@sslo/server/game/CurrentPlayer") {}

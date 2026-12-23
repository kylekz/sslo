import { Effect, Layer, Schema } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { PAGE_HEADERS, PAGE_STYLE } from "../http/page.ts";
import { limitPerMinute } from "../http/RateLimit.ts";
import { NewPassword } from "./IdentityRoutes.ts";
import { Memberships } from "./Memberships.ts";

/** The reset token is in the part of the address after #, which browsers never send, so it stays out of all logs. */
const page = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Choose a new password</title>
${PAGE_STYLE}
<h1>Choose a new password</h1>
<form>
  <label for="password">New password</label>
  <input id="password" type="password" minlength="8" maxlength="20" autocomplete="new-password" required>
  <button>Save password</button>
</form>
<p id="message" role="status"></p>
<script>
  const form = document.querySelector("form");
  const message = document.getElementById("message");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const response = await fetch("/reset", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: location.hash.slice(1), password: document.getElementById("password").value }),
    });
    if (response.ok) form.remove();
    message.textContent = response.ok
      ? "Your password is saved. You can now sign in to the game with it."
      : response.status === 400
        ? "Use 8 to 20 letters, numbers and symbols, without spaces."
        : "This link has expired or was already used. Ask for a new one in the game.";
  });
</script>
</html>`;

const Body = Schema.Struct({
  token: Schema.String.check(Schema.isMaxLength(128)),
  password: NewPassword,
});

export const ResetPasswordRoutes = Layer.mergeAll(
  HttpRouter.add(
    "GET",
    "/reset",
    HttpServerResponse.html(page).pipe(HttpServerResponse.setHeaders(PAGE_HEADERS)),
  ),
  HttpRouter.add(
    "POST",
    "/reset",
    Effect.gen(function* () {
      const { token, password } = yield* HttpServerRequest.schemaBodyJson(Body);
      yield* (yield* Memberships).resetPassword(token, password);
      return HttpServerResponse.empty();
    }).pipe(
      Effect.catchTag("IdentityError", () =>
        Effect.succeed(HttpServerResponse.empty({ status: 410 })),
      ),
      Effect.catch(() => Effect.succeed(HttpServerResponse.empty({ status: 400 }))),
    ),
  ),
).pipe(Layer.provide(limitPerMinute("reset", 20)));

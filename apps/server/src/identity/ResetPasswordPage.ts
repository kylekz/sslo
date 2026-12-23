import { Effect, Schema } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { NewPassword } from "./IdentityRoutes.ts";
import { Memberships } from "./Memberships.ts";

/** The reset token is in the part of the address after #, which browsers never send, so it stays out of all logs. */
const page = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Choose a new password</title>
<style>
  body { font: 16px/1.5 system-ui, sans-serif; max-width: 24rem; margin: 15vh auto; padding: 0 1rem; color: #223; }
  input, button { font: inherit; width: 100%; box-sizing: border-box; padding: .6rem; margin: .4rem 0 1rem; }
</style>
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

const HEADERS = {
  "cache-control": "no-store",
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'",
  "referrer-policy": "no-referrer",
};

const Body = Schema.Struct({ token: Schema.String, password: NewPassword });

export const ResetPasswordRoutes = [
  HttpRouter.add("GET", "/reset", HttpServerResponse.html(page).pipe(HttpServerResponse.setHeaders(HEADERS))),
  HttpRouter.add(
    "POST",
    "/reset",
    Effect.gen(function* () {
      const { token, password } = yield* HttpServerRequest.schemaBodyJson(Body);
      yield* (yield* Memberships).resetPassword(token, password);
      return HttpServerResponse.empty();
    }).pipe(
      Effect.catchTag("IdentityError", () => Effect.succeed(HttpServerResponse.empty({ status: 410 }))),
      Effect.catch(() => Effect.succeed(HttpServerResponse.empty({ status: 400 }))),
    ),
  ),
] as const;

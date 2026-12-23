import { Effect, Layer } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { limitPerMinute } from "../http/RateLimit.ts";
import { Credentials } from "./IdentityRoutes.ts";
import { Memberships } from "./Memberships.ts";
import { PAGE_HEADERS, PAGE_STYLE } from "../http/page.ts";

/** Opened inside the game by the "My game" button. It is the only place where a member can delete their ID. */
const page = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Your ID</title>
${PAGE_STYLE}
<h1>Your ID</h1>
<p>The gift for signing up is in the game: open Message at the top of the lobby.</p>
<h2>Delete your ID</h2>
<p>This deletes your ID, your email address and everything in your game: cards, scores and currency. Nobody can bring it back.</p>
<form>
  <label for="id">ID</label>
  <input id="id" autocomplete="username" required>
  <label for="password">Password</label>
  <input id="password" type="password" autocomplete="current-password" required>
  <button>Delete everything</button>
</form>
<p id="message" role="status"></p>
<script>
  // The game puts its access token into the address. The page does not need it
  history.replaceState(null, "", location.pathname);
  const form = document.querySelector("form");
  const message = document.getElementById("message");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const response = await fetch("/member/delete", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: document.getElementById("id").value, pass: document.getElementById("password").value }),
    });
    if (response.ok) form.remove();
    message.textContent = response.ok
      ? "Your ID and your game are deleted. Close this page and restart the game."
      : response.status === 429
        ? "Too many attempts. Please try again later."
        : "The ID or the password is wrong.";
  });
</script>
</html>`;

export const MemberPageRoutes = Layer.mergeAll(
  HttpRouter.add(
    "GET",
    "/id/page/games",
    HttpServerResponse.html(page).pipe(HttpServerResponse.setHeaders(PAGE_HEADERS)),
    { redactedParams: ["access_token"] },
  ),
  HttpRouter.add(
    "POST",
    "/member/delete",
    Effect.gen(function* () {
      const { id, pass } = yield* HttpServerRequest.schemaBodyJson(Credentials);
      const members = yield* Memberships;
      yield* members.remove(yield* members.signIn(id, pass));
      return HttpServerResponse.empty();
    }).pipe(
      Effect.catchTag("IdentityError", ({ isLimit }) =>
        Effect.succeed(HttpServerResponse.empty({ status: isLimit ? 429 : 403 })),
      ),
      Effect.catch(() => Effect.succeed(HttpServerResponse.empty({ status: 400 }))),
    ),
  ),
).pipe(Layer.provide(limitPerMinute("member", 20)));

import { Effect, Layer } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";
import { htmlPage, PAGE_HEADERS } from "./page.ts";

const TERMS = `<p>The original SuperStar LOONA has closed. This is a revival by fans, on a server of their own. Dalcomsoft and BlockBerry Creative have nothing to do with it.</p>
<ul>
<li>Nothing costs real money, and nothing you own here has any value outside the game.</li>
<li>The game can change, fail or close at any time, and your progress can be lost.</li>
<li>Other players see your nickname and your status message. Keep them friendly. We can delete accounts that do harm.</li>
<li>Do not cheat, and do not disturb the server.</li>
<li>The music, the pictures and the game belong to their owners.</li>
</ul>`;

const SUPPORT = `<h2>Support</h2>
<p>There is no support team behind this game. If you forgot your ID or your password, the window for signing in helps you. If something is broken, tell the person you got the game from.</p>`;

const PRIVACY = htmlPage(
  "Privacy policy",
  `<p>This version of the game has no ads and no trackers. It only talks to our server, and to the app store's service for purchases, which the game starts but never uses.</p>
<h2>What we store</h2>
<ul>
<li><b>Your game:</b> nickname, language, profile, cards, scores, currencies with their history, missions, messages, and when you logged in.</li>
<li><b>If you create an ID:</b> the ID, your email address, and your password in a form that nobody can read.</li>
</ul>
<h2>What we use it for</h2>
<ul>
<li>Your game is there to be played. Other players see your nickname, profile, scores and league.</li>
<li>Your email address only gets the codes you ask for. Amazon delivers those emails for us.</li>
<li>Your network address limits how often someone can try passwords. We do not store it.</li>
</ul>
<h2>How to delete it</h2>
<p>Everything is deleted at once when you delete your account. Guests do that in the settings of the game, and members with an ID under "My game".</p>`,
);

/** The game sends players here who say that they are under 14. */
const SIGN_UP = htmlPage(
  "Creating an ID",
  `<p>An ID needs an email address, so you have to be at least 14 years old to create one.</p>
<p>If you are younger, you can play as a guest. That needs no email address.</p>
<p>If you are 14 or older, go back and tick the box about your age.</p>`,
);

const page = (path: `/${string}`, html: string) =>
  HttpRouter.add(
    "GET",
    path,
    Effect.succeed(HttpServerResponse.html(html).pipe(HttpServerResponse.setHeaders(PAGE_HEADERS))),
  );

/** The game opens these instead of the pages of Dalcomsoft. It puts a language and the name of the game before them. */
export const InfoPages = Layer.mergeAll(
  page("/p/:language/:game/tos", htmlPage("Terms of use", TERMS)),
  // Both buttons under "Support center" in the settings open this one
  page("/p/:language/:game/terms", htmlPage("Terms and support", `${TERMS}\n${SUPPORT}`)),
  page("/p/:language/:game/privacy", PRIVACY),
  page("/p/:language/:game/privacy-policy", PRIVACY),
  page("/p/:language/register", SIGN_UP),
);

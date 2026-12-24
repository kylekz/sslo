# Accounts

How the game signs players in, and what our server does with it. Signing up and in and the calls below have been **seen live** on Android, and so were a wrong and a right email code. The other codes and what they do were read from the client. File names are below `apps/server/src`.

[account-linking.md](account-linking.md) has the rest: turning a guest into a member and back, and deleting accounts.

## Two kinds of account

- **Guest**: the client creates it with `Account.createAuthentication` and keeps the ID and secret on the device. Losing the device loses the account.
- **Dalcom ID**: a username and password that works on any device. The game calls Dalcomsoft's account service for these directly, so the patcher points `https://oauth.dalcomsoft.net/v1/` at `/id/` on our server. We call these players members.

The device has one slot for a login, so saving one kind overwrites the other:

|            | Guest           | Dalcom ID                            |
| ---------- | --------------- | ------------------------------------ |
| Name       | `userID`        | **the email address**                |
| Secret     | `localPassword` | the access token                     |
| Type       | none            | 3                                    |
| Also       |                 | refresh token and expiry time        |
| Login call | `Account.login` | `GET /user`, then `Account.loginSNS` |

The Google, Facebook and Apple buttons are switched off by rows 50, 51 and 52 of `GameConfigData`. `sslo build tables` sets them to false.

## Account service

Plain JSON over HTTP, answered in `identity/IdentityRoutes.ts`. The client reads the result from `code` in the body, so errors are HTTP 200 as well. 200 is success, with details in `data`. An exact, unscrambled password is in most requests.

| Path below `/id`              | Body                                                               | `data`                                                      | Used for                                                                  |
| ----------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------- | ------------------------------------------------------------------------- |
| `/account`                    | `id`, `pass`, `referrer`                                           |                                                             | Sign-up                                                                   |
| `/account/info`               | `id`, `pass`, `email`, `birthday`, `gender`, `isMailing`, `region` |                                                             | Sign-up                                                                   |
| `/account/info`               | `access_token`, `birthday`, `gender`, `isMailing`                  |                                                             | "Edit Information". We answer 200 and keep nothing                        |
| `/account/verify`             | `email`, `code`                                                    |                                                             | Sign-up                                                                   |
| `/account/verify/refresh`     | `id`, `pass`, `region`                                             |                                                             | Sends a new code                                                          |
| `/account/state`              | `id`, `pass`                                                       | `step` and the user fields                                  | Every sign-in on the title screen, and an unfinished sign-up              |
| `/token`                      | `id`, `pass` or `refresh_token`                                    | `access_token`, `token_type`, `expires_in`, `refresh_token` | Sign-in and refresh                                                       |
| `/user` (GET)                 | `access_token` in the query                                        | the user fields                                             | Sign-in and every launch                                                  |
| `/find/id`, `/find/pwd` (GET) | `email`, `region` in the query                                     |                                                             | Forgotten ID or password. The second also resets it in "Edit Information" |
| `/page/games` (GET)           | `access_token`, `client`, `device`, `region` in the query          | a web page                                                  | The "My game" button                                                      |

- Every POST body also has `grant_type`, except `/account` and `/account/verify`.
- `step` is the next sign-up screen: 0 email, 1 code, 2 finished.
- User fields: `id`, `user_id`, `email`, `birth_year`, `gender`, `mailing`, `is_linked`, `enable_reward`.
- **`email` must not be empty for someone who can sign in.** The client saves it as the account name, and an empty name means "no account". Ours always have one, because `/token` needs a confirmed address.
- **`is_linked` must be true exactly when the ID has a player.** It decides [what linking does](account-linking.md#if-the-id-already-has-a-game-account).

### Codes

`DalcomAccountControl.APIErrorCheck` handles the `code` of every reply. `identity/IdentityError.ts` has the ones we send.

| Code             | Message or effect                                                                                                            | When we send it                         |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| 200, -107        | Success                                                                                                                      | 200                                     |
| -101, -102, -103 | Invalid ID, password, email format                                                                                           | Same                                    |
| -104, -105       | ID taken, email taken                                                                                                        | Same                                    |
| -106             | "The ID or the Password is invalid, or there is no account signed up with the information."                                  | Wrong ID or password                    |
| -108             | "The email cannot be sent."                                                                                                  | Same                                    |
| -109, -121       | Wrong code, expired code                                                                                                     | Same. -121 also after too many guesses  |
| -112             | "Game data have been refreshed due to a login attempt from another device."                                                  | Never                                   |
| **-113**         | **"This account is yet to finish email verification process. Please retry the signup."**                                     | `/token` before the email is confirmed  |
| **-114**         | **Access token expired.** The client refreshes it and repeats the call. If it cannot, it clears the saved login and restarts | `/user` with a token that does not work |
| **-115, -116**   | **"The login information is either expired, or it failed at authorization", then it clears the saved login and restarts**    | -116 for a dead refresh token           |
| -117             | "The email address cannot be found."                                                                                         | Never, see below                        |
| -119             | "Dalcom ID cannot be found with the information."                                                                            | Never                                   |
| -120             | "The account has already finished Dalcom ID signup."                                                                         | Never                                   |
| -300             | "Please try again later."                                                                                                    | Over a [limit](#limits)                 |
| -100             | "Unknown error" with the address and code                                                                                    | Never                                   |
| Others           | The action fails without a message                                                                                           | Never                                   |

"Clears the saved login" includes a **guest** login, and that guest is then lost. So these must stay as they are:

- **`/token` with an unconfirmed email answers -113.** With -114, a guest who enters such an ID has no refresh token, and loses the account.
- **`/user` with an expired token answers -114.** With -116, members would have to sign in again whenever the token is older than its lifetime.
- **-116 is only for a refresh token that no longer works.**

`/find/id` and `/find/pwd` answer the same for unknown addresses.

### When a login expires

| Expired                                              | Reply | What the client does                                                                              |
| ---------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------- |
| Session token, in a call to the game server          | -3000 | Logs in with the saved login, then repeats the call                                               |
| Access token, in `GET /user` at launch               | -114  | Refreshes it and repeats                                                                          |
| Access token, in `Account.loginSNS` at launch        | -3119 | Same                                                                                              |
| Access token, in the `loginSNS` that follows a -3000 | any   | "The login information is either expired...", then a restart. The launch then refreshes the token |

Our access tokens live a day longer than sessions, so the last row is rare.

**`expires_in` is always ten years**, whatever the real lifetime is. The client stores it when a password sign-in succeeds, even if a guest then backs out of linking. If that guest signs in again after the time is over, the client refreshes the old token first, and a successful refresh saves the ID's login over the guest's before the player has confirmed anything. The client uses the number for nothing else, and -114 reports the real expiry.

## Game server calls

The service number for Dalcom ID is 3. `token` is the `access_token` from above. The calls are in `players/AccountCalls.ts`.

1. `Account.checkSNS` `[3, token]` returns `{"isSigned": true}` when the member already has a game account.
2. If not, the client creates a guest and turns it into this member's account: `Account.createSNSAccount` `[provider, userID, secret, 3, token, nickname, language, device]`.
3. `Account.loginSNS` `[3, token, device, version]` has the same result as `Account.login`.

`device` is 1 for iOS and 2 for Android, from the client's own `Channel` list. The iOS value has not been seen live.

Both logins push a session token with `refreshAccessToken`. The client sends it as the second parameter of every later call. The server answers -3000 if it does not match the player, and the client then logs in again. If a newer login replaced it, the answer is -3009, which shows the duplicate login popup.

## What our server does

- **Emails** go through Amazon SES. A sign-up needs the six-digit code, which works for 15 minutes, and only for the address it was sent to. Only confirmed addresses are exclusive, so nobody can block an address they do not own.
- **Passwords** are stored as Argon2id hashes. Tokens, codes and guest secrets are stored as SHA-256 hashes, so a copy of the database cannot be used to log in.
- **Lifetimes**: access tokens 31 days, refresh tokens 90 days or a minute after they were used, sessions 30 days. A new login replaces the previous session.
- **Password reset** sends a link to a page at `/reset`, which works for an hour. Using it ends every session and token of the member.
- **Logs** leave out the tokens and emails that the client puts into the query.

The screens still say "Dalcom ID", and the privacy links open Dalcomsoft's website.

### Limits

They are in `packages/auth/src/Attempts.ts`, and count separately for each network the requests come from:

| What                            | One network          | All networks together |
| ------------------------------- | -------------------- | --------------------- |
| Account requests                | 60 a minute          |                       |
| Sign-ins with one ID            | 20 in 15 minutes     | 300 in 15 minutes     |
| Guesses of one email code       | 5 in 15 minutes      | 50 in 15 minutes      |
| Emails to one address           | 5 an hour            | 20 an hour            |
| Emails to anyone                | 10 an hour           | 100 an hour           |
| Requests to "My game", `/reset` | 20 a minute for each |                       |

- A refresh at `/token` counts too. If it is refused, the client takes the login for lost and clears it, so the member has to sign in again. With 60 requests a minute for one network, that takes many players behind the same address.
- A large group of strangers can use up the limits for all networks. Members can still sign in and reset their password from networks where they signed in during the last 30 days, but nobody can sign up while the limit for all emails is reached.
- Everything is counted in memory. Several servers would each count for themselves, and a restart forgets the networks.

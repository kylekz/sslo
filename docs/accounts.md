# Accounts

How the game signs players in, and what our server does with it. Everything here has been **seen live** on Android unless marked **unconfirmed**.

## Two kinds of account

- **Guest**: the client creates it with `Account.createAuthentication` and keeps the ID and secret on the device. Losing the device loses the account.
- **Dalcom ID**: a username and password that works on any device. The game calls Dalcomsoft's account service for these directly, so the patcher points `https://oauth.dalcomsoft.net/v1/` at `/id/` on our server.

The Google, Facebook and Apple buttons are switched off by rows 50, 51 and 52 of `GameConfigData`. `build_assets.py` sets them to false.

## Account service

Plain JSON over HTTP. The client reads the result from `code` in the body, so errors are HTTP 200 as well. 200 is success, with details in `data`. An exact, unscrambled password is in most requests.

| Path below `/id`              | Body                                                               | `data`                                                      |
| ----------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------- |
| `/account`                    | `id`, `pass`, `referrer`                                           |                                                             |
| `/account/info`               | `id`, `pass`, `email`, `birthday`, `gender`, `isMailing`, `region` |                                                             |
| `/account/verify`             | `email`, `code`                                                    |                                                             |
| `/account/verify/refresh`     | `id`, `pass`, `region`                                             |                                                             |
| `/account/state`              | `id`, `pass`                                                       | `step` and the user fields                                  |
| `/token`                      | `id`, `pass` or `refresh_token`                                    | `access_token`, `token_type`, `expires_in`, `refresh_token` |
| `/user` (GET)                 | `access_token` in the query                                        | the user fields                                             |
| `/find/id`, `/find/pwd` (GET) | `email`, `region` in the query                                     |                                                             |
| `/page/games` (GET)           | `access_token` in the query                                        | A web page, opened by the "My game" button                  |

- `step` is the next sign-up screen: 0 email, 1 code, 2 finished. The client asks for it on every sign-in.
- User fields: `id`, `user_id`, `email`, `birth_year`, `gender`, `mailing`, `is_linked`, `enable_reward`.

| Code             | Message shown                                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| -101, -102, -103 | Invalid ID, password or email format                                                                                                             |
| -104             | The ID is taken                                                                                                                                  |
| -105             | The email is taken                                                                                                                               |
| -106             | Wrong ID or password                                                                                                                             |
| -108             | The email could not be sent                                                                                                                      |
| -109             | Wrong verification code                                                                                                                          |
| -113             | Email not verified yet                                                                                                                           |
| -114             | Access token expired. The client renews it with the refresh token. **A guest has none and loses their login**, so never use it for anything else |
| -115, -116       | Refresh token expired. The client forgets its saved login                                                                                        |
| -121             | Verification code expired                                                                                                                        |
| -300             | Try again later                                                                                                                                  |

## Game server calls

The service number for Dalcom ID is 3. `token` is the `access_token` from above.

1. `Account.checkSNS` `[3, token]` returns `{"isSigned": true}` when the player already has a game account.
2. If not, the client creates a guest and turns it into this player's account: `Account.createSNSAccount` `[provider, userID, secret, 3, token, nickname, language, device]`.
3. `Account.loginSNS` `[3, token, device, version]` has the same result as `Account.login`.

`device` is 1 for iOS and 2 for Android, from the client's own list. The iOS value has not been seen live.

Both logins push a session token with `refreshAccessToken`. The client sends it as the second parameter of every later call. The server answers -3000 if it does not match the player, and the client then logs in again.

The client can also link a guest to an ID, disconnect it again and delete the account. See [account-linking.md](account-linking.md).

## What our server does

- **Emails** go through Amazon SES. A sign-up needs the six-digit code, which works for 15 minutes and five guesses, and only for the address it was sent to. Only confirmed addresses are exclusive, so nobody can block an address they do not own.
- **Passwords** are stored as Argon2id hashes. Tokens, codes and guest secrets are stored as SHA-256 hashes, so a copy of the database cannot be used to log in.
- **Lifetimes**: access tokens 31 days, refresh tokens 90 days or a minute after they were used, sessions 30 days. A new login replaces the previous session.
- **Password reset** sends a link to a page at `/reset`. Using it ends every session and token of the player.
- **Linking** keeps the old login working until the new one is used for the first time, so a lost reply cannot lose an account.
- **Deleting** a guest happens in the game. Members delete their ID and game on the "My game" page.
- **Limits**, counted for each network the requests come from: 60 account requests a minute, 20 sign-ins in 15 minutes for one ID, 10 emails an hour, 5 of them to one address, and 5 guesses of an email code.
- **All networks together** have higher limits: 300 sign-ins in 15 minutes for one ID, 20 emails an hour to one address, and 100 emails an hour to anyone. A large group of strangers can use those up. Members can still sign in and reset their password from networks where they signed in during the last 30 days, but nobody can sign up while the limit for all emails is reached.
- Both are counted in memory. Several servers would each count for themselves, and a restart forgets the networks.

The screens still say "Dalcom ID", and the privacy links open Dalcomsoft's website.

# Accounts

How the game signs players in, and what our server does with it. Everything here has been **seen live** on Android unless marked **unconfirmed**.

## Two kinds of account

- **Guest**: the client creates it with `Account.createAuthentication` and keeps the ID and secret on the device. Losing the device loses the account.
- **Dalcom ID**: a username and password that works on any device. The game calls Dalcomsoft's account service for these directly, so the patcher points `https://oauth.dalcomsoft.net/v1/` at `/id/` on our server.

The Google, Facebook and Apple buttons are switched off by rows 50, 51 and 52 of `GameConfigData`. `build_assets.py` sets them to false.

## Account service

Plain JSON over HTTP. The client reads the result from `code` in the body, so errors are HTTP 200 as well. 200 is success, with details in `data`. An exact, unscrambled password is in most requests.

| Path below `/id` | Body | `data` |
|---|---|---|
| `/account` | `id`, `pass`, `referrer` | |
| `/account/info` | `id`, `pass`, `email`, `birthday`, `gender`, `isMailing`, `region` | |
| `/account/verify` | `email`, `code` | |
| `/account/verify/refresh` | `id`, `pass`, `region` | |
| `/account/state` | `id`, `pass` | `step` and the user fields |
| `/token` | `id`, `pass` or `refresh_token` | `access_token`, `token_type`, `expires_in`, `refresh_token` |
| `/user` (GET) | `access_token` in the query | the user fields |

- `step` is the next sign-up screen: 0 email, 1 code, 2 finished. The client asks for it on every sign-in.
- User fields: `id`, `user_id`, `email`, `birth_year`, `gender`, `mailing`, `is_linked`, `enable_reward`.

| Code | Message shown |
|---|---|
| -101, -102, -103 | Invalid ID, password or email format |
| -104 | The ID is taken |
| -105 | The email is taken |
| -106 | Wrong ID or password |
| -109 | Wrong verification code |
| -114 | Email not verified yet |
| -116 | Session expired |
| -121 | Verification code expired |

## Game server calls

The service number for Dalcom ID is 3. `token` is the `access_token` from above.

1. `Account.checkSNS` `[3, token]` returns `{"isSigned": true}` when the player already has a game account.
2. If not, the client creates a guest and turns it into this player's account: `Account.createSNSAccount` `[provider, userID, secret, 3, token, nickname, language, device]`.
3. `Account.loginSNS` `[3, token, device, version]` has the same result as `Account.login`.

`device` is 2 for Android, and 1 for iOS going by the order of the values (**unconfirmed**).

Both logins push a session token with `refreshAccessToken`. The client sends it as the second parameter of every later call. The server answers -3000 if it does not match the player, and the client then logs in again.

## Shortcuts to replace later

- Any verification code is accepted, and no email is sent.
- Password recovery, turning a guest into a Dalcom ID and changing account details are not supported.
- Session tokens never expire.
- Passwords travel unencrypted, because the server has no HTTPS. They are stored as Argon2 hashes.
- The screens still say "Dalcom ID", and the privacy links open Dalcomsoft's website.

# Linking and deleting accounts

How the client turns a guest into a Dalcom ID player, undoes it, and deletes an account, and what the server must answer.
Everything here is read from `libil2cpp.so`, the text tables and the layout file of the settings screen. Only creating a new ID as a guest and disconnecting it, with and without a valid Dalcom token, have been seen live, on Android.

- **Unconfirmed** marks what is inferred rather than read.
- **Default** marks our own proposal, with the reasoning. It is safe to change.

Read [accounts.md](accounts.md) first for the account service, and [boot-flow.md](boot-flow.md) for the response rules. `uid` and `token` are the first two parameters of every game server call here. "Dalcom token" is the `access_token` from the account service, which is a different thing. "Pass-through codes" are the ones listed in [cards.md](cards.md). Any other code shows the generic popup and restarts the game.

## The five things most likely to go wrong

1. **The wrong account service code destroys a guest account.** -114, -115 and -116 can erase the saved guest login. "Email not verified" is **-113**, not -114. See [Account service codes](#6-account-service-codes).
2. **`Account.checkDalcomSSOReward` must succeed with an object, right after linking.** With `"result":null` or a restart code, the client never saves the new login.
3. **Linking does not log in again.** The player ID and session token must keep working.
4. **`email` in the account service's user fields must not be empty.** The client saves it as the account name, and an empty name means "no account".
5. **A Dalcom ID player has no "Delete Account" button.** They have to disconnect first, which makes them a guest.

## Calls at a glance

| Wire name                      | Params                                 | `result`              |
| ------------------------------ | -------------------------------------- | --------------------- |
| `Account.conversion`           | `uid, token, 3, Dalcom token`          | ignored               |
| `Account.checkDalcomSSOReward` | `uid, token, Dalcom token`             | `{"enable_reward":0}` |
| `Account.disconnectDalcomSSO`  | `uid, token, Dalcom token`             | new guest login       |
| `Account.leave`                | `uid, token, provider, userID, secret` | ignored               |

These four are all the client uses for a Dalcom ID. [Section 5](#5-calls-that-cannot-be-reached) lists the ones it never sends.

## 1. The settings screen

The account panel depends on the kind of account:

| Panel     | Button           | What it does                                            |
| --------- | ---------------- | ------------------------------------------------------- |
| Guest     | Sign Up          | Opens the Dalcom ID popup                               |
|           | Sign In          | Opens "Select the account type", then the same popup    |
|           | Delete Account   | [Section 4](#4-deleting-an-account)                     |
| Dalcom ID | My game          | Refreshes the Dalcom token, then opens a web page       |
|           | Edit Information | Newsletter switch and password reset email              |
|           | Sign Out         | Clears the saved login and restarts. **No server call** |
|           | (no label)       | Disconnects, [section 3](#3-disconnecting-a-dalcom-id)  |

- The last button uses text 114004403, which is missing from `lcd`, so it is blank. Add the text in `build_assets.py`, for example "Disconnect". The matching of labels to buttons comes from the layout file and is **unconfirmed** on screen.
- With `gcd` 50 to 52 set to false, only the Dalcom ID remains under "Select the account type".
- `gcd` 60011 (true today) switches the Dalcom ID on. If false, the buttons only show "This service is to be added later."
- The lobby can also open the Dalcom ID popup for a guest, as an event. It behaves the same.

### What the client saves

|            | Guest           | Dalcom ID                            |
| ---------- | --------------- | ------------------------------------ |
| Name       | `userID`        | **the email address**                |
| Secret     | `localPassword` | the Dalcom token                     |
| Type       | none            | 3                                    |
| Also       |                 | refresh token and expiry time        |
| Login call | `Account.login` | `GET /user`, then `Account.loginSNS` |

There is one slot. Saving one kind overwrites the other, so after linking the guest login is gone from the device.

## 2. Linking a guest

The popup offers three ways. All of them end in `Account.conversion`.

| Choice                 | Calls before `conversion`                                         | On success                                                                                |
| ---------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Dalcom ID Sign In      | `/token`, `/user`                                                 | `/token` and `/user` again                                                                |
| Create a New Dalcom ID | `/account`, `/account/info`, `/account/verify`, `/token`, `/user` | nothing more                                                                              |
| Sign-up Check          | `/token`                                                          | "It will be linked to the account you are currently accessing", then `/token` and `/user` |

Then, for all three:

1. `Account.checkDalcomSSOReward`.
2. The client saves the email and the Dalcom token as the login.
3. A welcome popup, and the settings close. **There is no new login and no restart.** The player goes on with the same `uid`, session token and data.

On the next launch the client calls `/user`, then `Account.loginSNS`. It does not call `checkSNS`.

### `Account.conversion`, params `[uid, token, 3, "<Dalcom token>"]`

```json
{ "code": 1000, "result": null, "invoke": [] }
```

`uid` and `token` identify the guest. The server finds the ID from the Dalcom token and links the two.

| Code                           | Sign In, Sign-up Check                               | Create a New Dalcom ID        |
| ------------------------------ | ---------------------------------------------------- | ----------------------------- |
| -3104                          | "The account has already finished Dalcom ID signup." | "Unknown error" with the code |
| -3123, -3124                   | "Unknown error" with the code, then the text above   | the same                      |
| Other pass-through codes       | Like -3104                                           | the same                      |
| -3121, -3122, -1000 and others | Generic popup, then a restart as a guest             | the same                      |

- **Use -3104 for every refusal**, although -3124 has the better name (`DALCOM_SSO_ALREADY_CONNECTION`). It gives the cleanest message.
- After any of these popups the player is still a guest, and can try again.

### `Account.checkDalcomSSOReward`, params `[uid, token, "<Dalcom token>"]`

```json
{ "code": 1000, "result": { "enable_reward": 0 }, "invoke": [] }
```

- 1 only puts a "new" mark on the "My game" button and the top bar.
- A pass-through code is harmless, and linking continues.
- **Do not use -3121 or -3122**, although their names fit ("not connected", "already earned"). They restart the game before the login is saved.

### If the ID already has a game account

`is_linked` in the `/user` reply decides this. It must be true exactly when the Dalcom ID has a player.

| Where         | What happens                                                                                                                                          |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign In       | "The social service account already has another game account connected. Do you wish to load the other account data? \* Current data will be removed." |
| Sign-up Check | `conversion` is called anyway, because this way never asks for `/user`. Answer -3104                                                                  |

If the player accepts the first popup:

1. The client calls `/token` and `/user` again. **`conversion` is not called.**
2. It saves the Dalcom ID login over the guest login, says the game will restart, and restarts.
3. It logs in with `loginSNS` and gets the other account.

**The server is never told that the guest was abandoned.** Nobody can log in to it any more, because its secret is gone from the device. **Default:** keep it. It costs little, and it is the only way to help a player who tapped OK by mistake.

### Lost replies

- **Same guest and same ID again: answer 1000.** The client offers to resend after a timeout.
- **Keep the guest login valid until the first `loginSNS` of that player.** The client saves the new login only at the end. If the second `/token` fails or the game is closed before that, it starts again with the guest login.
- If that happens, the guest panel shows again. Signing in then offers to load "the other account", which is the same one, so nothing is lost.

## 3. Disconnecting a Dalcom ID

The blank button shows two warnings ("Disconnecting makes your account a guest account"), then the client:

1. Deletes its refresh token and expiry time, **before** it asks the server.
2. Calls `Account.disconnectDalcomSSO`.
3. On success saves the new guest login and redraws the panel as a guest. No new login, no restart, same `uid` and session token.

### `Account.disconnectDalcomSSO`, params `[uid, token, "<Dalcom token>"]`

```json
{
  "code": 1000,
  "result": { "provider": 0, "userID": "guest00002", "localPassword": "any-secret" },
  "invoke": []
}
```

- This is a **new** login for the same player. Both strings must be set. `provider` is not read.
- A null `result` throws, and nothing is saved.
- The Dalcom ID itself still exists. It has no player any more, so `is_linked` becomes false.

| Code                     | Effect                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------- |
| -3125, -3126, -3127      | "Unknown error" with the code. The player stays connected. We send -3125                                |
| -3002                    | "Your account was signed in from another device", then the saved login is cleared and the game restarts |
| Other pass-through codes | Nothing is shown                                                                                        |

**This call can lose an account.** If the reply does not arrive, the device still has the Dalcom ID login, while the server has already removed the link. The next `loginSNS` would then find no player and create a new one.

- **Default:** create the guest login, but keep the link until that guest login is used for the first time. A `loginSNS` before that cancels the disconnect.
- A repeated call returns a login that works. Create a new secret if only a hash is stored, and replace the unused one.
- Require a Dalcom token of the linked ID. The reply is a login that works for good, so without this a stolen session token would be enough to take over the account.
- The token can expire during a long session. The player then sees the error, and has to sign in with their password at the next launch, because the client has already deleted its refresh token.

## 4. Deleting an account

Only guests see the button. The player types their nickname, and the client compares it with its own copy. A wrong one shows "Nickname information does not match." without a call.

### `Account.leave`, params `[uid, token, 0, "<userID>", "<localPassword>"]`

```json
{ "code": 1000, "result": null, "invoke": [] }
```

After success the client:

1. Clears the saved login, the player ID and all player data in memory.
2. Shows "The account has been deleted."
3. Restarts, and the title offers a new guest or a Dalcom ID.

| Code                     | Effect                                                         |
| ------------------------ | -------------------------------------------------------------- |
| -3002                    | "Nickname information does not match.", then back to the input |
| Other pass-through codes | No message. The settings stay hidden (**unconfirmed**)         |

- Check `userID` and `localPassword` as in a login. Use -3002 if they do not fit.
- The provider is always 0. The membership form with a password exists in the code, but no account can have that type.
- **Default:** remember a deleted login for a day, and answer 1000 if the same `leave` arrives again. Otherwise a lost reply ends in -3000, a failed login and a confusing restart.
- **Default:** delete at once. The popup says that the account cannot be recovered.

### The Dalcom ID itself

**The client has no call that deletes a Dalcom ID.** `leave` is not accompanied by any call to the account service. The complete list of its addresses is in [section 6](#6-account-service-codes).

A Dalcom ID player deletes their game data by disconnecting and then using "Delete Account" as a guest. The ID, with the email address and the password, stays.

**Default:** offer it on the "My game" page, which is ours. The client opens it inside the game, in a web view, with the Dalcom token:

```
GET /id/page/games?access_token=<token>&client=<bundle ID>&device=<2 Android, 1 other>&region=<EN, KR...>
```

The page is needed anyway, because the button opens it. The token is in the address, so keep it out of the logs, and ask for the password before deleting.

## 5. Calls that cannot be reached

| Wire name                                            | Params                                                                   | Why                                                                                                                                                                     |
| ---------------------------------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Account.connectSNS`                                 | `uid, token, 0 to 2, SNS token`                                          | Google, Facebook and Apple only. Hidden by `gcd` 50 to 52                                                                                                               |
| `Account.disconnectSNSBegin`, `disconnectSNSConfirm` | `uid, token`                                                             | Same                                                                                                                                                                    |
| `Account.checkAppleID`                               | `code`                                                                   | Same                                                                                                                                                                    |
| `Account.deleteAppleTokenData`                       | `uid, token, code`                                                       | Same                                                                                                                                                                    |
| `Account.changeAuthentication`                       | `uid, token, authObjectID, secret, provider, new ID, new secret, device` | Old email membership. Its sign-up screen only opens from the link `ss://signup`, which no table contains. The screens to change the email and password are never opened |

**Default:** answer all of them with -1000, and never send an `ss://signup` link.

## 6. Account service codes

`DalcomAccountControl.APIErrorCheck` handles the `code` of every account service reply:

| Code             | Message or effect                                                                                                            |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 200, -107        | Success                                                                                                                      |
| -101, -102, -103 | Invalid ID, password, email format                                                                                           |
| -104, -105       | ID taken, email taken                                                                                                        |
| -106             | "The ID or the Password is invalid, or there is no account signed up with the information."                                  |
| -108             | "The email cannot be sent."                                                                                                  |
| -109, -121       | Wrong code, expired code                                                                                                     |
| -112             | "Game data have been refreshed due to a login attempt from another device."                                                  |
| **-113**         | **"This account is yet to finish email verification process. Please retry the signup."**                                     |
| **-114**         | **Dalcom token expired.** The client refreshes it and repeats the call. If it cannot, it clears the saved login and restarts |
| **-115, -116**   | **"The login information is either expired, or it failed at authorization", then it clears the saved login and restarts**    |
| -117             | "The email address cannot be found."                                                                                         |
| -119             | "Dalcom ID cannot be found with the information."                                                                            |
| -120             | "The account has already finished Dalcom ID signup."                                                                         |
| -300             | "Please try again later."                                                                                                    |
| -100             | "Unknown error" with the address and code                                                                                    |
| Others           | The action fails without a message                                                                                           |

"Clears the saved login" includes a **guest** login, and that guest is then lost. So:

- **`/token` with an unverified email must answer -113.** With -114, a guest who enters such an ID has no refresh token, and loses the account.
- **`/user` with an expired token must answer -114.** With -116, every Dalcom ID player has to sign in again once the token is older than its lifetime.
- **Answer -115 or -116 only for a refresh token that no longer works.**

### When a login expires

| Expired                                              | Reply | What the client does                                                                              |
| ---------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------- |
| Session token, in a call to the game server          | -3000 | Logs in with the saved login, then repeats the call                                               |
| Dalcom token, in `GET /user` at launch               | -114  | Refreshes it and repeats                                                                          |
| Dalcom token, in `Account.loginSNS` at launch        | -3119 | Same                                                                                              |
| Dalcom token, in the `loginSNS` that follows a -3000 | any   | "The login information is either expired...", then a restart. The launch then refreshes the token |

**Default:** let the Dalcom token live longer than a session token, so that the last row is rare.

### `expires_in`

The client stores the expiry time when a password sign-in succeeds, even if the player then backs out of linking. If the same guest signs in again after that time, it refreshes the old token first. **A successful refresh saves a Dalcom ID login over the guest login**, before the player has confirmed anything.

**Default:** send a very large `expires_in`, such as 315360000 (10 years), whatever the real lifetime is. The client uses the number for nothing else, and -114 reports the real expiry.

### Addresses

All are below `/id` on our server.

| Request                                                                                          | Used by                                                                         |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| `POST /account`, `/account/info`, `/account/verify`, `/account/verify/refresh`, `/account/state` | Sign-up                                                                         |
| `POST /token`                                                                                    | Sign-in and refresh                                                             |
| `GET /user`                                                                                      | Sign-in and every launch                                                        |
| `GET /find/id?email=&region=`, `/find/pwd?email=&region=`                                        | Find ID and password. The second is also the reset button in "Edit Information" |
| `POST /account/info` with `access_token` instead of `id` and `pass`                              | "Edit Information". The body also has `birthday`, `gender` and `isMailing`      |
| `GET /page/games`                                                                                | "My game"                                                                       |

Every POST body also has `grant_type`, except `/account` and `/account/verify`.

## 7. Types

- **`user.equipedLobbyBgList` is a list of numbers**, the background codes: `[1001,1002]`. `myLobbyBg` is one number or null, and `artistPack` too.
- **`Account.getUserMusicContentsStatus` returns a list of objects**, all numbers:

```json
{
  "code": 1000,
  "result": [{ "contentsCode": 1, "type": 1, "status": 2, "tabCode": 1 }],
  "invoke": []
}
```

`contentsCode` is a row of `mc`. `type` is 1 picture or 2 video. `status` is 0 locked, 1 can be claimed, 2 owned. Both tables for it (`mc`, `mct`) are empty, so `[]` is right today. It must be an array, not null.

## 8. Other calls from settings and profile

| Call                                                                 | Reachable?                                                                                                                            | Smallest safe reply                                               |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `Account.searchUser` `[uid, token, nickname]`                        | **Yes**, the search button on the profile                                                                                             | `[]`, which shows "No result found."                              |
| `Account.changeLanguage` `[uid, token, language]`                    | **Yes**, the language setting                                                                                                         | 1000 with null. A pass-through code leaves the language as it was |
| `Account.requestReward` `[uid, token, "sso"]`                        | Only from the link `ss://reward?type=sso`, which no table contains. Dalcomsoft's own "My game" page probably had it (**unconfirmed**) | -3120, nothing is shown                                           |
| `Account.checkQRCodeCouponUseAndProvide` `[uid, token, coupon]`      | Only when the app is opened from a Firebase link with `qr_code_coupon`. Not in practice                                               | -3120, "QR code reward acquisition failed."                       |
| `Account.getUserDataWithNickname` `[uid, token, nickname]`           | No. Only the gift popup uses it, and its buttons are off                                                                              | -5002                                                             |
| `Account.unlockUserMusicContents` `[uid, token, contentsCode, type]` | No, while `mc` is empty                                                                                                               | -1000                                                             |
| `loginResult`, `ResultPlayComplete`                                  | **Not calls.** They are client functions that read the replies of `login`, `loginSNS` and the song results                            |                                                                   |

### `Account.searchUser`

```json
{
  "code": 1000,
  "result": [{ "objectID": 2, "profileImage": null, "leagueWeeklyID": null, "nickname": "OTHER" }],
  "invoke": []
}
```

- The client moves an exact match to the top. Tapping a player opens their profile with `Game.getUserInfo`, see [missions.md](missions.md).
- It must be an array. With a pass-through code nothing is shown.
- **Default:** match the start of the name without regard to case, return at most 20, and require 2 characters.

### Coupons

If coupons are ever wanted: 1000 shows "QR code reward has been obtained. Please check in the message box.", so the reward goes there and `result` is ignored. -5118 shows "You have already obtained a QR code reward."

## 9. What a production server must enforce

1. One player has at most one Dalcom ID, and one Dalcom ID at most one player. Enforce it in the database, so that two calls at once cannot both succeed.
2. `conversion`, `disconnectDalcomSSO` and `leave` need a valid session of that player. The Dalcom token in `conversion` must be valid, and its email verified. The one in `disconnectDalcomSSO` must belong to the linked ID.
   - `conversion` only sends the session token, and nothing else about the guest login.
3. Each of them is one transaction, and safe to repeat.
4. `leave` checks the guest login again, not only the session.
5. After `leave`, all sessions and logins of the player stop working, and the nickname is free.
6. After the first `loginSNS` of a linked player, the old guest login stops working.
7. Guest secrets, Dalcom tokens and passwords never appear in logs, including the addresses of `/user` and `/page/games`.
8. Limit the rate of `searchUser` and all password checks.

## 10. Decisions to make

| Question                                                | Default                                |
| ------------------------------------------------------- | -------------------------------------- |
| What happens to a guest abandoned for another account   | Kept                                   |
| How long the guest login works after linking            | Until the first `loginSNS`             |
| When a disconnect becomes final                         | When the new guest login is first used |
| Are accounts deleted at once or after a waiting period? | At once                                |
| How a player deletes the Dalcom ID itself               | On the "My game" page                  |
| Reward for linking                                      | None. `enable_reward` stays 0          |
| How the search matches names                            | Start of the name, 20 results          |

## 11. Corrections to other documents

- [accounts.md](accounts.md) lists -114 as "Email not verified yet". The client reads it as "token expired". Not verified is -113.
- [accounts.md](accounts.md) lists -116 as "Session expired". That is right for a dead refresh token, but it also erases the saved login.
- [accounts.md](accounts.md) leaves "`device` is 1 for iOS" unconfirmed. The `Channel` list in the client says 1 iOS, 2 Android.

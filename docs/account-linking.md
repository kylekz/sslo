# Linking and deleting accounts

How the client turns a guest into a Dalcom ID player, undoes it, and deletes an account, and what our server does. The server's part is in `players/AccountLinks.ts`. File names are below `apps/server/src`.

The client's part was read from `libil2cpp.so`, the text tables and the layout file of the settings screen. **Seen live** on Android: creating a new ID as a guest, with a wrong and a right email code, the settings of a member, and disconnecting with and without a valid Dalcom token. **Unconfirmed** marks what is inferred.

Read [accounts.md](accounts.md) first for the account service and its codes. `uid` and `token` are the first two parameters of every call here. "Dalcom token" is the `access_token` from the account service, which is a different thing. "Pass-through codes" are the ones listed in [cards.md](cards.md). Any other code shows the generic popup and restarts the game.

## What must stay true

1. **The account service sends the right codes.** -114, -115 and -116 can erase the saved login of a guest, see [Codes](accounts.md#codes).
2. **`Account.checkDalcomSSOReward` succeeds with an object, right after linking.** With `"result":null` or a restart code, the client never saves the new login.
3. **Linking does not log in again.** The player ID and session token keep working.
4. **The old login works until the new one is used for the first time.** The client only saves the new one at the end, so otherwise a lost reply would lose the account.
5. **One player has at most one Dalcom ID, and one Dalcom ID at most one player.** The database enforces it.

## Calls at a glance

| Wire name                      | Params                                 | `result`              |
| ------------------------------ | -------------------------------------- | --------------------- |
| `Account.conversion`           | `uid, token, 3, Dalcom token`          | ignored               |
| `Account.checkDalcomSSOReward` | `uid, token, Dalcom token`             | `{"enable_reward":0}` |
| `Account.disconnectDalcomSSO`  | `uid, token, Dalcom token`             | new guest login       |
| `Account.leave`                | `uid, token, provider, userID, secret` | ignored               |

These four are all the client uses to link, unlink and delete. [accounts.md](accounts.md#game-server-calls) has the calls for signing in. [Section 5](#5-calls-that-cannot-be-reached) lists the ones it never sends.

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
|           | Disconnect       | [Section 3](#3-disconnecting-a-dalcom-id)               |

- **A Dalcom ID player has no "Delete Account" button.** They have to disconnect first, which makes them a guest, or use "My game".
- The last button uses text 114004403, which the original `lcd` lacks. `sslo build tables` adds "Disconnect".
- A member sees "My game", and below it "Edit Information", "Sign Out" and "Disconnect" in this order (**seen live**). For guests, the matching of labels to buttons comes from the layout file.
- With `gcd` 50 to 52 set to false, only the Dalcom ID remains under "Select the account type".
- `gcd` 60011 (true) switches the Dalcom ID on. If false, the buttons only show "This service is to be added later."
- The lobby can also open the Dalcom ID popup for a guest, as an event. It behaves the same.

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
| -3123, -3124                   | "Unknown error" with the code, then the text above   | "Unknown error" with the code |
| Other pass-through codes       | Like -3104                                           | "Unknown error" with the code |
| -3121, -3122, -1000 and others | Generic popup, then a restart as a guest             | the same                      |

- We answer -3104 if the ID or the player is already linked to another, or if the email is not confirmed. -3124 has the better name (`DALCOM_SSO_ALREADY_CONNECTION`), but -3104 gives the cleaner message. A Dalcom token that does not work gets -3119.
- After any of these popups the player is still a guest, and can try again.
- The same guest and the same ID again gets 1000, because the client offers to resend after a timeout.
- The call only sends the session token, and nothing else about the guest login.

### The gift

**A player gets 50 diamonds for the first ID, in the mailbox.** The amount is part of a picture that the game shows to guests. It is paid once for each player, also when an ID is created before the first game (`Account.createSNSAccount`).

### `Account.checkDalcomSSOReward`, params `[uid, token, "<Dalcom token>"]`

```json
{ "code": 1000, "result": { "enable_reward": 0 }, "invoke": [] }
```

- We always send 0, although there is a gift. 1 only puts a "new" mark on the "My game" button and the top bar.
- A pass-through code is harmless, and linking continues.
- **Do not use -3121 or -3122**, although their names fit ("not connected", "already earned"). They restart the game before the login is saved.

### If the ID already has a game account

`is_linked` in the `/user` reply decides this.

| Where         | What happens                                                                                                                                          |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign In       | "The social service account already has another game account connected. Do you wish to load the other account data? \* Current data will be removed." |
| Sign-up Check | `conversion` is called anyway, because this way never asks for `/user`. We answer -3104                                                               |

If the player accepts the first popup:

1. The client calls `/token` and `/user` again. **`conversion` is not called.**
2. It saves the Dalcom ID login over the guest login, says the game will restart, and restarts.
3. It logs in with `loginSNS` and gets the other account.

**The server is never told that the guest was abandoned.** Nobody can log in to it any more, because its secret is gone from the device. We keep it, because it is the only way to help a player who tapped OK by mistake.

### Lost replies

The guest login ends with the first `loginSNS` of the player. If the second `/token` fails or the game is closed before the client saved the new login, it starts again with the guest login, and the guest panel shows. Signing in then offers to load "the other account", which is the same one, so nothing is lost.

## 3. Disconnecting a Dalcom ID

The button shows two warnings ("Disconnecting makes your account a guest account"), then the client:

1. Deletes its refresh token and expiry time, **before** it asks the server.
2. Calls `Account.disconnectDalcomSSO`.
3. On success saves the new guest login and redraws the panel as a guest at once (**seen live**). No new login, no restart, same `uid` and session token. After a restart, the game logs in as this guest (**seen live**).

### `Account.disconnectDalcomSSO`, params `[uid, token, "<Dalcom token>"]`

```json
{
  "code": 1000,
  "result": { "provider": 0, "userID": "guest00002", "localPassword": "any-secret" },
  "invoke": []
}
```

This is a **new** login for the same player. Both strings must be set. `provider` is not read. A null `result` throws, and nothing is saved.

| Code                     | Effect                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------- |
| -3125, -3126, -3127      | "Unknown error" with the code. The player stays connected. We send -3125 (**seen live**)                |
| -3002                    | "Your account was signed in from another device", then the saved login is cleared and the game restarts |
| Other pass-through codes | Nothing is shown                                                                                        |

- **The link only ends when the new guest login is used for the first time.** Until then `is_linked` stays true, and a `loginSNS` cancels the disconnect. Without this a lost reply would lose the account: the device would still have the Dalcom ID login, and `loginSNS` would find no player.
- A repeated call makes another guest login, which replaces the unused one. Resetting the password removes it too.
- The Dalcom ID itself still exists afterwards, without a player.
- **The Dalcom token has to belong to the linked ID.** The reply is a login that works for good, so with only the session token a thief could take over the account.
- The Dalcom token can expire during a long session. The player then sees the error, and has to sign in with their password at the next launch, because the client has already deleted its refresh token.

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

- The server checks `userID` and `localPassword` again, and answers -3002 if they are not this player's.
- It deletes the player and everything they own at once, as the popup says. The nickname is free again.
- The provider is always 0. The membership form with a password exists in the code, but no account can have that type.
- If the reply gets lost and the client sends the call again, it gets -3000, because the session is gone. The login that follows fails with -3001, which clears the saved login. The account is deleted, but the player never sees the message.

### The Dalcom ID itself

**The client has no call that deletes a Dalcom ID.** If a player disconnects and then deletes the guest, the ID stays, with its email address and password.

Members delete their ID and their game together on the "My game" page (`identity/MemberPage.ts`), after entering their ID and password. The client opens it inside the game, in a web view, with the Dalcom token in the address:

```
GET /id/page/games?access_token=<token>&client=<bundle ID>&device=<2 Android, 1 other>&region=<EN, KR...>
```

The page does not use the token, and removes it from the address.

## 5. Calls that cannot be reached

Not built. The server answers them with -1000, like every call it does not know.

| Wire name                                            | Params                                                                   | Why                                                                                                                                                                     |
| ---------------------------------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Account.connectSNS`                                 | `uid, token, 0 to 2, SNS token`                                          | Google, Facebook and Apple only. Hidden by `gcd` 50 to 52                                                                                                               |
| `Account.disconnectSNSBegin`, `disconnectSNSConfirm` | `uid, token`                                                             | Same                                                                                                                                                                    |
| `Account.checkAppleID`                               | `code`                                                                   | Same                                                                                                                                                                    |
| `Account.deleteAppleTokenData`                       | `uid, token, code`                                                       | Same                                                                                                                                                                    |
| `Account.changeAuthentication`                       | `uid, token, authObjectID, secret, provider, new ID, new secret, device` | Old email membership. Its sign-up screen only opens from the link `ss://signup`, which no table contains. The screens to change the email and password are never opened |

Never put an `ss://signup` link into a message or a banner.

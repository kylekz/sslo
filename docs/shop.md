# Shop: currencies, song rewards, mailbox and profile

What a replacement server must do for everything that spends or grants currency outside the card system.
Everything here is read from `libil2cpp.so` and the tables in `work/fan/bundle/master`. Nothing in this document has been seen live yet.

- **Unconfirmed** marks what is inferred rather than read.
- **Default** marks a value the original never exposed. It is our proposal, with the reasoning, and is safe to change.

Read [boot-flow.md](boot-flow.md) first for the response rules. [cards.md](cards.md) has the full list of error codes, the reward object, card packs and `Store.buyInvenExpand`. [song-loop.md](song-loop.md) has the song calls. `uid` and `token` are the first two parameters of every call. Tables are named by their short file name, such as `hps` for `hps.json`.

## The five things most likely to go wrong

1. **The diamond tab is locked in the real table, and that hangs the game.** Tapping the diamond "+" waits forever. See [Tables to change](#tables-to-change).
2. **Mailbox rewards need the tag `takeAttachment`.** Without it the client drops them silently.
3. **The mailbox does not open unless `Promotion.getAdminInfo` returns an entry with code 2.**
4. **Every `...Begin` call must be refused.** That alone guarantees that nobody is charged.
5. **Each `Store.getBuyCount` row needs all six code keys.** Missing ones count as product 0 of the other shops.

## Calls at a glance

| Wire name                                       | Params after `uid, token`                    | `result`              |
| ----------------------------------------------- | -------------------------------------------- | --------------------- |
| `Store.buyHeadphone`                            | `code`                                       | rewards               |
| `Store.buyRhythmPoint`                          | `code`                                       | rewards               |
| `Store.buySpecialItem`                          | `code`                                       | rewards               |
| `Store.buyRecommendItem`                        | `code`, stock the client last saw (int)      | rewards               |
| `Store.checkDuplicateItem`                      | shop type (short), `code` (int)              | object                |
| `Store.selectItem`                              | `storeCode` (long), card or group code (int) | rewards               |
| `Store.buyLobbyBgItem`                          | `code`                                       | ignored               |
| `Store.buyArtistPack`                           | `code`                                       | rewards               |
| `Store.getMyArtistPack`                         | none                                         | list                  |
| `Store.equipArtistPack`                         | `artistPackID`, `isEquip` (bool)             | ignored               |
| `Store.getMyStoreInfo`                          | none                                         | object                |
| `Store.buyMyStore`                              | `objectID` (long)                            | rewards               |
| `Store.resetMyStoreList`                        | resets already used (int)                    | object                |
| `Store.getBuyCount`                             | none                                         | list                  |
| `Store.getLimitedBuyCount`                      | **no params at all: `[]`**                   | ignored, uses a push  |
| `Store.getConsumableItemCount`                  | none                                         | list                  |
| `Store.getPurchaseEvent`, `getMembership`       | none                                         | `[]`                  |
| `Store.isAvailablePopupStore`                   | `"[1,2]"`                                    | list                  |
| `PostBox.pullNoticeMessage`                     | notice version                               | object                |
| `PostBox.getMessageList`                        | none                                         | list                  |
| `PostBox.takeAttachment`                        | message ID (long), `isLimited` (bool)        | rewards               |
| `PostBox.takeAttachmentAll`                     | none                                         | rewards               |
| `PostBox.takeAttachmentSelectItem`              | message ID, card code (int), `isLimited`     | rewards               |
| `PostBox.delete`                                | message ID                                   | ignored               |
| `Account.getUserData`                           | none                                         | object                |
| `Account.isValidNickname`, `changeNickname`     | nickname                                     | ignored               |
| `Account.changeProfileImage`, `buyProfileImage` | profile code (int)                           | ignored               |
| `Account.getBuyProfileImage`                    | none                                         | list of profile codes |
| `Account.getMyLobbyBgList`                      | none                                         | list                  |
| `Account.changeLobbyBgList`                     | background code (int), `equip` (bool)        | ignored               |
| `Account.changeMyLobbyBg`                       | background code (short)                      | ignored               |
| `Account.getMyInfo`                             | target user ID (long)                        | object                |
| `Account.changeMyInfo`                          | category (int), number (long), text          | ignored               |

"Rewards" is a list of the reward objects in [cards.md](cards.md). Where the result is ignored, send `{"code":1000,"result":null,"invoke":[]}`.

## 1. Currencies

### Balances in the login `user` object

| Currency           | Paid key      | Free key          | Top bar limit |
| ------------------ | ------------- | ----------------- | ------------- |
| Diamonds           | `diamond`     | `freeDiamond`     | 9,999,999     |
| Rhythm points (RP) | `rhythmPoint` | `freeRhythmPoint` | 999,999,999   |
| Headphones         | `headphone`   | `freeHeadphone`   | 99,999        |
| Dalcom coins       | `dalcomCoin`  | `freeDalcomCoin`  | 9,999,999     |

Three counters have no paid and free halves: `nicknameChanger`, `themeChanger` and the inventory pair `cardInvenExpandCount` and `maxCardInvenCount`.

- **Paid is spent first**, then free, for all four currencies (`UserControl.CalcDecrease`).
- The screen always shows paid plus free.
- **The client has no cap.** It adds whatever it is given, and the limits above only affect the display. **Default:** stop crediting at the top bar limits. All fields are 32-bit integers, so some cap is needed.

### Correcting a balance

No reply carries a balance, and **no push corrects one**. `diamondStatus` `[paid, free]` is stored, but only the "not enough diamonds" text of the gift screen reads it, and the gift buttons are switched off.

Two things do replace the client's numbers:

- A new login. Any code that shows the generic popup, such as -1000, restarts the game and causes one.
- `Account.getUserData`, which the client calls when it opens the link `ss://userinfo`. The link can be on a mailbox message or a news banner.

```json
{
  "code": 1000,
  "result": {
    "nickname": "PLAYER",
    "user": { "objectID": 1, "userType": 1, "specialUserCode": 0 }
  },
  "invoke": []
}
```

`user` is shortened here. It must be the complete login object, because it replaces the old one. Put `userType` and `specialUserCode` inside it, since this call does not copy them from the outside. Never answer it with an error: the client reads `result` without checking the code and hangs.

## 2. Headphone recharge

`gcd` 6 is the limit (20) and `gcd` 3 the interval (1,200,000 ms).

### On the client

`UserControl.UpdateHeadphone` runs once at login and then on every frame, except in four scenes such as the song itself. Leaving the song catches up.

```
total = headphone + freeHeadphone
if total >= 20: stop
ticks = floor((now - lastHeadphoneCharge) / 1200000)
if ticks < 1: stop
if total + ticks >= 20:
    freeHeadphone = 20 - headphone
    lastHeadphoneCharge = now
else:
    freeHeadphone += ticks
    lastHeadphoneCharge += ticks * 1200000
```

When a song starts (`UserControl.UseHeadphone`): if the total is **exactly 20**, `lastHeadphoneCharge` becomes now. Then 1 is taken, paid first.

- Above 20 nothing recharges, and `lastHeadphoneCharge` goes stale. That is harmless while headphones are spent one at a time, because the total has to pass through 20.
- The superstar league takes 3 at once (`cmm` 15), so it can jump over 20 and leave the client with an old timestamp. The server should set the time whenever a spend crosses from 20 or more to below 20.

### On the server

1. Run the same function before every read or change of the headphones, with server time.
2. Send the settled `freeHeadphone` and `lastHeadphoneCharge` at login. The client runs its own update at once and gets the same answer.
3. Take 1 when `Game.stageStart` or `Game.rehearsalStageStart` succeeds.
4. **Default:** if the player has 0 and the next one is due within 5 seconds, grant it early. The two clocks are never exactly equal, and a refused start restarts the game.

**Ignore `isADFree` in `stageStart`.** It means "I watched an ad, so do not charge me", and a modified client can always send true. With ads switched off, refuse the call or charge as usual.

## 3. Song rewards

### What the client calculates

`IngameScene.WriteResultData` works out a number and **never shows or uses it**. Only the `reward` list of `stageComplete` counts.

```
s = score / 15000 + 165 + weight * bonus
```

| Part     | Value                                | `gcd`          |
| -------- | ------------------------------------ | -------------- |
| 165      | base                                 | 15401          |
| 15000    | score divisor                        | 15402          |
| `bonus`  | 18 easy, 45 normal, 90 hard          | 15403 to 15405 |
| `weight` | 0.5 good, 1 perfect, 2 super perfect | 15002 to 15004 |

- `weight` belongs to the most common judgement. In a tie, the better one wins. Misses are not compared.
- The client then stores two parts: `ceil(s)` as the "level bonus", and `round(2 * s) - ceil(s)` as the "game money". Together they make about `2 * s`.
- For a challenge play both are 0.
- What the old server paid, `s` or `2 * s`, is unknown.

**Default:** pay `ceil(s)`, and nothing for a challenge. A good hard play of 2,000,000 points gives 479 RP. With 20 diamonds for 10,000 RP and 1,000 RP for a card, doubling it is a safe way to be more generous.

### Bonuses

| Tag                           | Rule                                                                                                                                                             |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `clearReward`                 | The amount above                                                                                                                                                 |
| `leagueBonus`                 | `lwi.rate` of the player's weekly league class: 1.0 for class 0, up to 1.8 for class 8. The texts say 10% to 80%. **Default:** `floor(clearReward * (rate - 1))` |
| `anniversaryBonus`            | Not used. The table is set to raise the score instead, see below                                                                                                 |
| `burningTime`, `combackBonus` | Old server events. The rules are not in any table, so leave them out                                                                                             |

```json
{
  "code": 1000,
  "result": {
    "firstClearReward": null,
    "gotchaCardObjectID": 0,
    "challenge": null,
    "transactionID": 1,
    "ticketCount": 0,
    "reward": [
      { "tag": "clearReward", "item": 10, "quantity": 479, "context": [], "providableItemCode": 0 },
      { "tag": "leagueBonus", "item": 10, "quantity": 47, "context": [], "providableItemCode": 0 }
    ]
  },
  "invoke": []
}
```

Send a bonus tag only together with `clearReward`, because the client adds it to that entry. It credits the sum of all of them when the popup closes.

### How a score is made

From `ScoreData`. This is what bounds a legitimate score.

```
note  = 10000 * (3 + cardScore) / noteCount * difficulty
score = start + sum over hit notes of note * (weight + rave)
total = score + floor(score * anniversary / 100)
```

| Part          | Value                                                                           |
| ------------- | ------------------------------------------------------------------------------- |
| `cardScore`   | `score` of the card being used for that note, 0 for an empty slot               |
| `difficulty`  | 0.8 easy, 0.9 normal, 1.0 hard (`gcd` 15103 to 15105)                           |
| `weight`      | 0 miss, 0.5 good, 1 perfect, 2 super perfect                                    |
| `rave`        | 0, 0.3, 0.5, 0.7 or 0.9 (`gcd` 15201 to 15204)                                  |
| `start`       | Deck bonus, below                                                               |
| `anniversary` | 3 around the song's release date, plus 2 for each member whose birthday is near |

- The window is 3 days before the date to the end of the third day after it, in Korean time (`gcd` 40 to 43).
- **Deck bonus:** `gcd` 15901 to 15924 has six groups of four. The group is the deck's grade: none, C, B, A, S, R. The position is the theme level, 0 to 3.
  - The grade exists only if every active member has a card. It is the average of `cgd.gradeValue` (C 0, B 1, A 2.5, S 4, R 5), looked up between `minGradeValue` (exclusive) and `maxGradeValue` (inclusive).
  - The theme level is `floor(3 * cards of the most common theme / active members)`.
  - A second bonus adds a percentage of the first: entry `n` of the list in `gcd` 38, where `n` is the number of cards of that theme. For 11 cards that is 24%.
  - The most any 11-member deck can get is 620,000.

### Plausibility check

The song and difficulty come from the stored session, never from the client. With `miss`, `good`, `perfect`, `super` and `score` from the request:

| Check       | Rule                                                                                                                          |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Session     | Exists, belongs to the player, and is not finished                                                                            |
| Time        | At least the chart's `secLength` since `stageStart`, less a few seconds                                                       |
| Counts      | None negative, and `miss + good + perfect + super <= noteCount`                                                               |
| Upper bound | `score <= 1.1 * (start + 10000 * (3 + best) / noteCount * difficulty * (0.5 * good + perfect + 2 * super + 0.9 * hits)) + 1`  |
| Cards       | `best` is the highest `score` among the cards equipped at `stageStart`. Every `o` in the last parameter is one of them, or -1 |
| Sum         | `start` plus all `s` in the last parameter equals the score, within 2 points, when no anniversary applies                     |

- `hits` is good plus perfect plus super. The factor 1.1 covers an anniversary and several birthdays. Drop it to 1 when none applies.
- With every note super perfect and full rave on hard, a normal S5 deck of one theme reaches about 3.3 million, a normal R50 deck 6.5 million and a prism R50 deck 7.0 million.
- **Do not compare the highest combo with the note count.** Combo keeps rising during holds.
- **Take `noteCount` from the chart, not from `msd`.** I counted all 291 charts. 268 match the table and 23 do not: all charts of 7003, 21002, 22001, 23001, 23002, 24001 and 24002, plus 1004 easy and 3005 hard. The client counts every event on a lane the mode uses, whatever its `objectId`.
- Stars also use the chart's count, so the same rule applies there.
- **Default** for a failed check: answer 1000 with `"reward":[]`, save nothing and log it. A refusal restarts the game, which would punish honest players if a check is wrong.

This proves a score is possible, not that it was played. A modified client can still send a perfect result after waiting for the length of the song.

## 4. The shop screen

### How it opens

| From                                        | Tab                               |
| ------------------------------------------- | --------------------------------- |
| Lobby shop button                           | Home                              |
| "+" next to headphones, RP, diamonds, coins | Headphones, RP, Diamonds, Special |
| Card book, inventory                        | Card packs                        |
| "Not enough" popups                         | The matching currency             |
| Links such as `ss://store?menu=2000`        | That tab                          |

Opening makes these calls: `Account.getMyLobbyBgList`, `Store.getStoreCardPackPoint` `false`, then `Store.getLimitedBuyCount`. None of them can block the shop by failing.

### Which tabs show today

The client **ignores the dates of a tab** (`displayStartAt`, `displayEndAt`), which only affect banners. A tab shows if `smp.unLock` is true and, for four kinds, if it has items on sale.

| Tab                                 | Kind | Today                                                   |
| ----------------------------------- | ---- | ------------------------------------------------------- |
| 0 Home                              | 0    | Shows, but empty: its only banner (`shomep`) has ended  |
| 101 to 103 Recommended              | 1    | 101 shows while a limited theme is on, the others never |
| 2000 Premium packs, 2001 Card packs | 3    | Works, see [cards.md](cards.md)                         |
| 3000 Diamonds                       | 2    | **Locked** (`unLock` false)                             |
| 3001 RP, 3002 Headphones            | 4, 5 | Works                                                   |
| 4000 to 4003 Special                | 7    | **Locked**                                              |
| 6000 My Store                       | 8    | Locked, and its event ended in 2021                     |
| 7000 Free wallpaper                 | 9    | Works, 11 free backgrounds                              |
| 7001 Event wallpaper                | 9    | Shows 65 ended backgrounds that cannot be bought        |
| 8000 Artist pack                    | 10   | Works, 11 packs                                         |
| 9000 Inventory                      | 6    | Works, see [cards.md](cards.md)                         |
| 10000 Pop-up shop                   | 11   | Shows, but tapping it does nothing                      |

### Real money

These six calls start a real purchase:

- `Store.buyDiamondBegin`, `buyRecommendItemBegin`, `buyLobbyBgItemBegin`, `buyArtistPackBegin`: `[uid, token, code, clientVersion, channel]`
- `Store.buyPopupStoreBegin`: `[uid, token, code, channel]`
- `StarPass.buyPremiumPassBegin`: `[uid, token, starPassCode, clientVersion, channel]`

The client contacts Google or Apple only if the reply succeeds **and** contains a purchase ID (`StoreControl.IAP_StartPurchase`). So:

```json
{ "code": -6007, "result": null, "invoke": [] }
```

- This shows a "purchase failed" popup and goes no further. It works whatever the tables say, so it is the rule that must never break.
- Refuse the matching `...Check` calls the same way. They can only follow a successful `Begin`.
- No client patch is needed.

### Tables to change

The tables only decide what players see. Change them in the build of the data files.

**Why the locked diamond tab hangs:** `StoreAssist.Start` first shows the loading indicator, then looks up the tab for the requested kind. A locked tab is not in that lookup, so it throws and the indicator stays. The Special kind has the same problem, and the "+" for coins and the "not enough theme changers" popup use it. Inside the shop there is a fallback to Home, so only opening it from outside hangs. This is read from the code and should be tried once on a device.

| Table               | Change                                            | Effect                                                 |
| ------------------- | ------------------------------------------------- | ------------------------------------------------------ |
| `smp` 3000          | `unLock` true                                     | The "+" opens the shop instead of hanging              |
| `dis`, all rows     | `sellStartAt` in the far future, `sellEndAt` null | No diamond product is ever shown                       |
| `smp` 4000          | `unLock` true                                     | Same, for the coins "+"                                |
| `dcs`, all rows     | `sellStartAt` in the far future                   | Nothing special is on sale. Leave out rows you do want |
| `smp` 10000         | `unLock` false                                    | Removes the dead pop-up tab. Nothing opens it by kind  |
| `rcs`, `sts`, `spi` | none needed                                       | All have ended. Never extend a row that has a `sku`    |

- Opening an empty tab this way should show the shop with an empty page, and the other tabs still work (**unconfirmed**).
- Do not serve `dis` as `[]`. The rows' product names are also sent to the billing library at login, and login waits for its answer. What it does with no products at all is **unconfirmed**. Rows with a future start keep that step as it is now.
- Never lock 3001 or 3002. They are opened by kind as well.

## 5. Purchases with game currency

### Rules shared by all of them

1. The client checks its own balance, asks for confirmation and sends the call.
2. On success it takes the price in **its own table** from its own balance, paid first.
3. It credits the rewards when the reward popup closes.

So the server must use the same table version, charge exactly that price and return exactly what it grants.

What the shop does with a refusal (`StoreAssist.OpenBuyResultPopup`):

| Code                                                                | Effect                                |
| ------------------------------------------------------------------- | ------------------------------------- |
| -6001, -6004                                                        | Goes to the diamond or RP tab         |
| -6031                                                               | Returns to the shop                   |
| -6007                                                               | "The Shop is updated with new offers" |
| -6006, -6009, -6011, -6018 and other codes of the pass-through list | "The purchase could not be completed" |
| Codes outside that list, such as -1000                              | Generic popup, then a restart         |

None of these hangs.

**Prices are in different units per table.** `hps`, `rps` and `ces` have no currency column and always cost diamonds. `dcs.payment1` uses reward categories (4 and 9 diamonds, 5 and 10 RP). `ats`, `mse`, `rcs` and `prd` use another list: 1 and 2 diamonds, 3 and 4 RP.

### `Store.buyHeadphone` and `Store.buyRhythmPoint`, params `[uid, token, code]`

| `hps` code | Headphones | Diamonds |     | `rps` code | RP               | Diamonds |
| ---------- | ---------- | -------- | --- | ---------- | ---------------- | -------- |
| 0          | 10         | 5        |     | 0          | 5,000            | 10       |
| 1          | 20         | 10       |     | 1          | 10,000           | 20       |
| 2          | 40         | 20       |     | 2          | 25,000           | 50       |
| 3          | 60 + 10    | 30       |     | 3          | 50,000 + 2,500   | 100      |
| 4          | 100 + 20   | 50       |     | 4          | 150,000 + 11,250 | 300      |
| 5          | 200 + 75   | 100      |     | 5          | 250,000 + 25,000 | 500      |

No row has a limit or an end date.

```json
{
  "code": 1000,
  "result": [
    { "tag": "buyHeadphone", "item": 6, "quantity": 60, "context": [], "providableItemCode": 0 },
    { "tag": "buyHeadphone", "item": 11, "quantity": 10, "context": [], "providableItemCode": 0 }
  ],
  "invoke": []
}
```

- `[]` is the smallest valid result. The player pays and gets nothing on screen.
- The tag is free text here. The original value is unknown.
- **Default:** the quantity is paid (`item` 6 or 5) and the bonus is free (11 or 10). `hps.itemCategory` is 6, the paid kind. For RP it is **unconfirmed**. Players cannot tell the difference.
- Buying headphones can lift the total above 20, which pauses the recharge. That is the client's behaviour too.
- Both calls have a five-parameter form for gifts, `[uid, token, code, targetUserID, message]`. The gift buttons are off for every product, so refuse anything but three parameters.

### Lobby backgrounds

`lbs` lists what is sold and `lbg` holds the pictures. Codes 1001 to 1011 are free, have no dates and are called "available permanently". The other 65 were event gifts and have ended.

`Account.getMyLobbyBgList`:

```json
{ "code": 1000, "result": [{ "bgCode": 1001 }, { "bgCode": 1002 }], "invoke": [] }
```

- **Default:** always include all 11 codes in `gcd` 60007 (`DEFAULT_BG_LIST`), plus any the player was given.
- The client adds this list to what it has and never removes any.

`Store.buyLobbyBgItem` `[uid, token, code]`: on 1000 the client calls `getMyLobbyBgList` again, then takes `bgPrice`. So the new background must already be in that list.

- -5108 and -5109 show a notice, and -6007 shows the "updated" popup. Other pass-through codes close the popup silently.
- With the current table every purchasable row costs 0, and the default list already covers them. Answer -5108 for those, -6007 for the ended ones.

### Artist packs

11 packs of voices and buttons, 500 diamonds each. `ats` has three rows per pack, one for each `targetDevice`: 0 none, 1 iOS, 2 Android. All cost the same. **Ownership goes by `artistPackID`, not by `code`.**

`Store.buyArtistPack` `[uid, token, code]`:

```json
{
  "code": 1000,
  "result": [
    {
      "tag": "buyArtistPack",
      "item": 83,
      "quantity": 1,
      "providableItemCode": 0,
      "context": [{ "owner": 1, "artistPackCode": 0, "createdAt": 1766534400000 }]
    }
  ],
  "invoke": []
}
```

- **The tag must be exactly `buyArtistPack`.** Others are ignored, and the pack shows as not owned until the next login.
- `artistPackCode` is the `artistPackID`.
- -6056 shows "already owned". -6001 and -6004 go to the currency tab. Others return to the shop.

`Store.getMyArtistPack` returns the same context objects as a list, or `[]`.

`Store.equipArtistPack` `[uid, token, artistPackID, isEquip]`: the client sets `user.artistPack` to the ID, or to -1. Save the same, and send null or -1 at login when none is on. Refuse a pack the player does not own with -5110, which has its own message.

### Special items

All 17 rows of `dcs` are on tabs that are locked, so no call arrives today. To sell them, unlock a tab and keep the row's dates open.

| `dcs`   | Item                                    | Reward `item` | Diamonds                      |
| ------- | --------------------------------------- | ------------- | ----------------------------- |
| 0       | Theme exchanger                         | 14            | 1,800                         |
| 1       | 100% power-up card, once a day          | 15            | 2,500                         |
| 2 to 6  | Card selector R, S, A, B, C, once a day | 16            | 2,700, 1,400, 800, 400, 200   |
| 7 to 16 | Artist and group vouchers               | 32, 33        | Not sold, they are spent here |

- `payment2` and `price2` are a second price paid **on top of** the first. No row uses them.
- "Once a day" is `onedaySell`. But `buyCount` is 0 in every row, which means no limit. The two contradict each other, so choose a limit before selling these.
- Tickets are counted by `Store.getConsumableItemCount` at login: `[{"category":16,"code":0,"count":1}]`. `code` is `dcs.ItemDetailCode`.
- `Store.selectItem` `[uid, token, storeCode, cardCode]` spends one ticket and returns the card. For vouchers the last parameter is a group code, and the ticket cost is in `gcd` 200 to 209. -6038 has its own message. The rest of this flow is **unconfirmed**, because it cannot be reached.

### Recommended offers

All have ended. The server adds its own for limited packs (`content/LiveTables.ts`), and buying them works in the game. These are the rules:

- **`sellType` 2, or any row with a `sku`, is a real-money offer.** Our rows need `sku` null and `sellType` 0 or 1.
- `paymentType` 1 is diamonds, 3 is RP. The price is `price`, rounded.
- `buyCount` is the limit per player, 0 for none. `onedaySell` makes it a daily limit.
- `sellType` 1 has a shared stock, `totalBuyCount`.
- `linkData` hides an offer until the player has bought one of the linked ones.

Before buying, the client calls `Store.checkDuplicateItem` `[uid, token, 6, code]`:

```json
{ "code": 1000, "result": { "isAvailableToPurchase": true, "items": [] }, "invoke": [] }
```

Then `Store.buyRecommendItem` `[uid, token, code, stock]`. `stock` is the number the client last saw, and 0 for offers without one. Treat it as a hint only.

The stock comes from a push, sent with the reply to `Store.getLimitedBuyCount`. That call has an empty parameter list, so it cannot identify the player:

```json
{
  "code": 1000,
  "result": null,
  "invoke": [
    { "method": "limitedRecommendStore", "params": [{ "storeCode": 1, "remainCount": 250 }] }
  ]
}
```

### Purchase counts and resets

`Store.getBuyCount` at login:

```json
{
  "code": 1000,
  "result": [
    {
      "cardpackStoreCode": -1,
      "hpStoreCode": -1,
      "diamondStoreCode": -1,
      "rpStoreCode": -1,
      "specialStoreCode": 1,
      "recommendStoreCode": -1,
      "buyCnt": 1
    }
  ],
  "invoke": []
}
```

- One row for each product. **Set the five codes that do not apply to -1.** A missing key is read as 0, which is a real product in every shop, and the first row for a code wins.
- `[]` is right today: no product on sale has a limit.
- A product with a limit shows as sold out when `buyCnt` reaches its `buyCount`.
- The client adds 1 to its own count after each purchase.
- **Daily limits reset at midnight Korean time.** If the shop is open then, the client calls `getBuyCount` and `getLimitedBuyCount` again. So count only today's purchases for `onedaySell` rows, and all of them otherwise.
- Refuse a purchase over the limit with -6018.

### My Store

A daily list of random offers. It is locked, and `msI` ended in 2021, so `Store.getMyStoreInfo` is not called. To bring it back, unlock `smp` 6000 and extend `msI` 0.

```json
{
  "code": 1000,
  "result": {
    "infoDataCode": 0,
    "resetCount": 0,
    "storeList": [
      { "objectID": 1, "cardID": 1001, "availableCount": 1, "goodsType": 0, "myStoreDataCode": 0 }
    ]
  },
  "invoke": []
}
```

- `myStoreDataCode` is the row in `mse`, with price and grade. `cardID` is null for anything but a card.
- `goodsValue1` and `goodsValue2` of `msI` are both 3, probably 3 cards and 3 other items (**unconfirmed**). The odds of each row are not in any table.
- The list changes at midnight Korean time. The player can also reset it up to 10 times a day: free, then 30, 50, 70 and 100 diamonds, and 100 for the rest.
- `resetMyStoreList` sends the resets used so far, and the client only reads `storeList` from the reply. Refuse a wrong number with -6053, and too many with -6055.
- `buyMyStore` sends the `objectID` of the offer. -6050, -6051 and -6054 mean "ended", "sold out" and "not today's list".

## 6. Mailbox

### Opening it

`MessageAssist` reads the ad settings without a null check. If `Promotion.getAdminInfo` had no entry with code 2, opening the mailbox throws. Send all nine, switched off:

```json
{
  "code": 1000,
  "result": [
    { "code": 1, "isEnable": false, "dateTime": 0, "coolTimeHour": 0 },
    { "code": 2, "isEnable": false, "dateTime": 0, "coolTimeHour": 0 }
  ],
  "invoke": []
}
```

Codes: 1 lobby, 2 mailbox, 3 song reward, 4 schedule, 5 offer wall, 6 and 7 free packs, 8 free play, 9 card refresh. The example is shortened to two.

The client then calls `PostBox.pullNoticeMessage` `[uid, token, version]`, and after it succeeds, `PostBox.getMessageList`. It refreshes at most every 300 seconds (`gcd` 21001) unless the player opens the box or takes something.

```json
{ "code": 1000, "result": { "simpleNotice": [], "version": 0 }, "invoke": [] }
```

A scrolling notice is `{"code":1,"commentKR":"","commentEN":"Hello","intervalTime":60,"isEnable":true,"startAt":null,"endAt":null}`. It is applied only when `version` differs from the client's.

### `PostBox.getMessageList`, params `[uid, token]`

```json
{
  "code": 1000,
  "result": [
    {
      "objectID": 2,
      "provideItem": 9,
      "quantity": 50,
      "sender": null,
      "type": 2,
      "subject": "Welcome gift",
      "description": "{\"text\":\"Thanks for playing!\"}",
      "status": 0,
      "expiredAt": 1769126400000,
      "provideItemSub": null,
      "isLimited": true
    }
  ],
  "invoke": []
}
```

| Key                       | Meaning                                                                                       |
| ------------------------- | --------------------------------------------------------------------------------------------- |
| `objectID`                | Unique ID. Newest first by this number                                                        |
| `provideItem`, `quantity` | The reward, by category. **Both must be set** for the "take" button. Null for a plain message |
| `provideItemSub`          | Extra text for the item name, such as a grade letter for tickets                              |
| `sender`                  | Null shows the operator's name                                                                |
| `type`                    | Icon: 0 card, 1 notice, 2 event, 3 gift                                                       |
| `subject`, `description`  | **Never null.** Plain text, or `Locale@<lcd code>`. If one uses `Locale@`, the other must too |
| `status`                  | 0 new, 1 opened, 2 deleted, 3 expired. The client never uses it                               |
| `expiredAt`               | Shown, and checked, **only if `isLimited` is true**                                           |

- `description` can be JSON with `text`, `image` (a URL) and `href`. The link opens when the image is tapped, and can be an `ss://` link.
- One message carries one kind of reward. Send several messages for several rewards.
- Every message in the list is shown, so leave out claimed, deleted and expired ones.
- To mark new mail, push `{"method":"sendCardPackInPostBox","params":[]}` with any reply. It works for all rewards, not only packs.

### Taking rewards

`PostBox.takeAttachment` `[uid, token, messageID, isLimited]`:

```json
{
  "code": 1000,
  "result": [
    { "tag": "takeAttachment", "item": 9, "quantity": 50, "context": [], "providableItemCode": 0 }
  ],
  "invoke": []
}
```

- **The tag must contain `takeAttachment` or `duplicateItemReward`.** Everything else is dropped, and a null tag throws.
- Afterwards the client loads the list again, so the message must be gone by then.
- For cards, the client first checks that `quantity` more fit.
- -7010 shows "inventory full". Every other pass-through code does nothing visible, which suits a message that is already gone. Use -6009 for that.
- `isLimited` only repeats the flag of the message. Look the message up by its ID and ignore this.

`PostBox.takeAttachmentAll` `[uid, token]` returns everything taken, with the same tag. Merge each currency into one entry.

- Skip messages with a choice (`item` 16, 17, 62, 95). The client does not count them as claimable here.
- If the cards do not all fit, take what fits and leave the rest. **Default:** oldest first. If nothing fits, answer -7010. -5106 is the same for tickets.

**Choice messages:** taking a card selector returns the usual reply plus a push, then the client opens the card list and calls `PostBox.takeAttachmentSelectItem` `[uid, token, messageID, cardCode, isLimited]`. That reply is not filtered by tag.

```json
{ "method": "selectCardAvailable", "params": ["{\"itemCode\":16,\"code\":0}"] }
```

The parameter is a JSON string. Whether the first call should already remove the message is **unconfirmed**. Keep it until the choice is made.

### Deleting and expiry

- `PostBox.delete` `[uid, token, messageID]`. The client shows the button only on messages without a reward, and loads the list again on success. **Default:** for a message with an unclaimed reward, answer 1000 and delete nothing.
- Expired rewards cannot be claimed. Compare with server time, not with the client's list.
- **Default:** 30 days for rewards, the time used for overflow cards in [cards.md](cards.md).

## 7. Profile and account

### Nickname

1. `Account.isValidNickname` `[uid, token, name]`: 1000, -5000 taken, -5001 not allowed.
2. The client asks for confirmation, then calls `Account.changeNickname` with the same parameters and codes.
3. On success it uses one `nicknameChanger` if it has any, otherwise 50 diamonds (`gcd` 7), paid first.

- Any other code shows the generic popup and restarts.
- Length: 2 to 12 UTF-16 units (`gcd` 10201, 10202), no spaces.
- Characters: the ranges in `icd`, which are printable ASCII, Korean and a few full-width marks. Blocked words are in `wfd`. The client filters both, so the server must check them again.
- **`LeagueWeekly.getRank` must use the new name at once.** The client finds its own entry by ID and name, and hangs without it.
- Run the check again in `changeNickname`. Another player can take the name in between.

### Profile picture

`Account.changeProfileImage` `[uid, token, code]` sets `user.profileImage`.

- `prd` has 753 pictures. The 111 with `eventType` 0 are free for everyone. The other 642 are locked unless `Account.getBuyProfileImage` lists them: `[1012,1013]`.
- The locked ones were part of paid theme packages, so nothing in the game grants them now. They can be given as a reward with `item` 27.
- `Account.buyProfileImage` is never called with today's table, because no picture has a price. Refuse it with -6007.
- Do not use -5101 or -5102, although their names fit. They restart the game.

### Backgrounds in the lobby

`Account.changeLobbyBgList` `[uid, token, code, equip]` adds or removes one background from the slideshow, `user.equipedLobbyBgList`.

- The limit is 100 (`gcd` 60010). -5111 shows a message about it.
- The client never removes the last one. If the list is empty, it equips the first default background by itself and makes this call, so the server must accept it.
- `Account.changeMyLobbyBg` `[uid, token, code]` is only used by the profile step of the lobby tutorial. It replaces the whole list with that one background.
- Only accept backgrounds the player owns, including the 11 defaults.

### Player card

`Account.changeMyInfo` `[uid, token, category, number, text]`:

| Category | Meaning               | `number`                     | `text`             |
| -------- | --------------------- | ---------------------------- | ------------------ |
| 0, 1     | Top and bottom colour | -2                           | colour             |
| 2        | Leader card           | card `objectID`, -1 to clear | null               |
| 3        | Leader theme          | theme code, -1 to clear      | null               |
| 4        | Background            | background code, -1 to clear | null               |
| 5        | Status message        | -2                           | 1 to 40 characters |

`Account.getMyInfo` `[uid, token, targetUserID]` returns it, for the player and for others:

```json
{
  "code": 1000,
  "result": {
    "uiColorTop": null,
    "uiColorBottom": null,
    "repCardInfo": { "cardObejctID": 101, "cardID": 1001, "cardGrade": 0, "cardLevel": 1 },
    "repThemeCode": 1001,
    "repThemeCardList": [],
    "repLobbyBgCode": 1001,
    "stateMsg": "Hello"
  },
  "invoke": []
}
```

- `cardObejctID` is spelled that way. `{}` is the smallest result.
- -5116 shows "message not allowed" for the status message. Other codes restart the game.
- This leader card is separate from `user.leaderCard`, which follows the last song played.

### Others

- **Favourite songs and groups:** `Game.setFavorites` in [song-loop.md](song-loop.md), and `CardBook.setFavoriteGroup` in [cards.md](cards.md).
- **`Account.changeMyMember`** exists but nothing in the client calls it. Leave it out.

## 8. What a production server must enforce

The general rules in [cards.md](cards.md) apply here too: ownership, exact parameters, one transaction per call, and one request at a time for each player. In addition:

**Purchases**

1. No `...Begin` or `...Check` call ever succeeds. Test this for all six products.
2. The row exists, is within its dates in server time, belongs to an unlocked tab, and has no `sku`.
3. The price comes from the server's copy of the table, in the version the client was given.
4. Limits are counted on the server. A daily limit uses the Korean date.
5. Gift forms with five parameters are refused.

**Headphones and songs**

6. Recharge uses server time only. `isADFree` never changes the price.
7. A headphone is taken for every start, including restarts and rehearsals.
8. A session can be completed once. The same call again returns the stored reply and pays nothing.
9. Rewards are calculated by the server from the stored song, difficulty and deck, and only after the plausibility check.
10. `Game.provideRewardAgain` and `Promotion.provideAdminReward` give rewards for ads. Refuse them with -9007 while ads are off.

**Mailbox**

11. A message belongs to the player, is not expired, and pays once. Mark it as taken in the same transaction that credits the reward.
12. A chosen card must be in the list that message offers.

**Profile**

13. Pictures, backgrounds, artist packs and leader cards must be owned.
14. Names and messages pass the length, character and word checks on the server. Names are unique without regard to case.

**Records**

15. Keep a ledger: every change of a balance with its reason, amount and resulting balance, paid and free separately. Without a balance in the replies, this is the only way to explain a difference.

### Which calls can safely run twice

After a timeout the client sends the same call again, with nothing to mark it as a repeat.

| Call                                                                   | Second run                                                             |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `takeAttachment`, `takeAttachmentAll`, `delete`                        | Safe, the message is gone                                              |
| `buyLobbyBgItem`, `buyArtistPack`                                      | Safe, already owned                                                    |
| `buyMyStore`, `resetMyStoreList`                                       | Safe, the offer or the reset number no longer matches                  |
| `changeNickname`                                                       | Same name again: answer 1000 and charge nothing                        |
| `stageComplete`                                                        | Safe with a stored reply                                               |
| `stageStart`                                                           | Costs a second headphone, and the first session never completes        |
| `buyHeadphone`, `buyRhythmPoint`, `buySpecialItem`, `buyRecommendItem` | **Buys twice.** Use the stored reply described in [cards.md](cards.md) |

A refused repeat of a call that worked leaves the player without the popup, and their screen shows the old balance until the next login. Sending the stored reply is better wherever it is possible.

## 9. Decisions to make

| Question                                                         | Default                          |
| ---------------------------------------------------------------- | -------------------------------- |
| RP for a song: `s` or `2 * s`                                    | `ceil(s)`                        |
| League bonus rounding                                            | Down                             |
| Burning time and comeback bonus                                  | Off                              |
| Is there any way to get diamonds other than free rewards?        | No. Nothing is sold              |
| Unlock the diamond and Special tabs to avoid the hang            | Yes, with empty contents         |
| Sell the theme exchanger, selectors and power-up card            | No. If yes, choose a daily limit |
| Bring back My Store                                              | No. Its odds are unknown         |
| Paid or free kind for bought headphones and RP                   | Quantity paid, bonus free        |
| Balance caps                                                     | The top bar limits               |
| Free backgrounds owned from the start                            | Yes, all 11                      |
| How players get the 642 locked pictures and 65 event backgrounds | Not decided. Mailbox gifts work  |
| What to do with an impossible score                              | Accept, pay nothing, log it      |
| How long mail is kept                                            | 30 days                          |
| Can a player delete an unclaimed reward?                         | No                               |

## 10. Corrections to other documents

- [song-loop.md](song-loop.md) says the note counts in `msd` should match the charts. For 23 charts they do not. It also describes the reward formula as the client's own amount, but the client never shows it.
- [charts.md](charts.md) says `objectId` must be 0 for notes. Real charts also use 2, 7, 12 and 14 (songs 2006, 11001, 9002 and 8001), and the client counts those notes too.
- [boot-flow.md](boot-flow.md) lists the `diamondStatus` push. It does not update the balance.
- [api.md](api.md) shows C# names. The wire names that differ are in the tables above and in [cards.md](cards.md). `Promotion.getUpdateNoticeData` is sent as `getNoticePopupData`, and `getGMEvent` as `getGMEventInfo`.

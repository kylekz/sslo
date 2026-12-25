# Shop: currencies, song rewards, mailbox and profile

Everything that spends or grants currency outside the card system, and the profile: how the client handles it, and what our server does.

The client's part was read from `libil2cpp.so` and the tables. **Seen live** means the running game confirmed it, and **unconfirmed** marks a guess. File names are below `apps/server/src`.

Read [boot-flow.md](boot-flow.md) first for the response rules. [cards.md](cards.md) has the full list of error codes, the reward object, card packs and `Store.buyInvenExpand`. [song-loop.md](song-loop.md) has the song calls. `uid` and `token` are the first two parameters of every call. Tables are named by their short file name, such as `hps` for `hps.json`.

## What must stay true

1. **Every `...Begin` call is refused.** That alone guarantees that nobody is charged, see [Real money](#real-money).
2. **The diamond tab stays unlocked in the tables.** If it is locked, tapping the diamond "+" waits forever, see [Tables we change](#tables-we-change).
3. **Mailbox rewards have the tag `takeAttachment`.** The client drops any other silently.
4. **`Promotion.getAdminInfo` returns an entry with code 2.** Otherwise the mailbox does not open.
5. **Each `Store.getBuyCount` row has all six code keys.** Missing ones count as product 0 of the other shops.
6. **The server charges exactly the price in the client's tables.** The client takes that price from its own copy of the balance, and nothing corrects it before the next login.

## Calls at a glance

| Wire name                                                | Params after `uid, token`                | `result`             |
| -------------------------------------------------------- | ---------------------------------------- | -------------------- |
| `Store.buyHeadphone`, `buyRhythmPoint`, `buySpecialItem` | `code`                                   | rewards              |
| `Store.buyRecommendItem`                                 | `code`, stock the client last saw (int)  | rewards              |
| `Store.checkDuplicateItem`                               | shop type (short), `code` (int)          | object               |
| `Store.buyLobbyBgItem`                                   | `code` (short)                           | ignored              |
| `Store.buyArtistPack`                                    | `code`                                   | rewards              |
| `Store.getMyArtistPack`                                  | none                                     | list                 |
| `Store.equipArtistPack`                                  | `artistPackID`, `isEquip` (bool)         | ignored              |
| `Store.getBuyCount`                                      | none                                     | list                 |
| `Store.getLimitedBuyCount`                               | **no params at all: `[]`**               | ignored, uses a push |
| `Store.getConsumableItemCount`                           | none                                     | list, always `[]`    |
| `Store.getPurchaseEvent`, `getMembership`                | none                                     | always `[]`          |
| `Store.isAvailablePopupStore`                            | `"[1,2]"`                                | always `[]`          |
| `PostBox.pullNoticeMessage`                              | notice version                           | object               |
| `PostBox.getMessageList`                                 | none                                     | list                 |
| `PostBox.takeAttachment`                                 | message ID (long), `isLimited` (bool)    | rewards              |
| `PostBox.takeAttachmentAll`                              | none                                     | rewards              |
| `PostBox.takeAttachmentSelectItem`                       | message ID, card code (int), `isLimited` | rewards              |
| `PostBox.delete`                                         | message ID                               | ignored              |
| `Account.isValidNickname`, `changeNickname`              | nickname                                 | ignored              |
| `Account.changeProfileImage`                             | profile code (int)                       | ignored              |
| `Account.getBuyProfileImage`                             | none                                     | list of codes        |
| `Account.getMyLobbyBgList`                               | none                                     | list                 |
| `Account.changeLobbyBgList`                              | background code (int), `equip` (bool)    | ignored              |
| `Account.changeMyLobbyBg`                                | background code (short)                  | ignored              |
| `Account.getMyInfo`                                      | target user ID (long)                    | object               |
| `Account.changeMyInfo`                                   | category (int), number (long), text      | ignored              |
| `Account.searchUser`                                     | nickname                                 | list                 |
| `Account.changeLanguage`                                 | language                                 | ignored              |

"Rewards" is a list of the reward objects in [cards.md](cards.md#9-the-reward-object). Where the result is ignored, the reply is `{"code":1000,"result":null,"invoke":[]}`.

**Not for sale.** The server answers these with -6007:

- `Account.buyProfileImage`, with `code`.
- `Store.buyMyStore`, with `objectID` (long).
- Everything in [Real money](#real-money).

**Not built.** The server answers these with -1000, like every call it does not know. Nothing in the game leads to them today:

| Wire name                         | Params after `uid, token`                    | Needs                                         |
| --------------------------------- | -------------------------------------------- | --------------------------------------------- |
| `Store.selectItem`                | `storeCode` (long), card or group code (int) | A ticket, see [Special items](#special-items) |
| `Store.resetMyStoreList`          | resets already used (int)                    | [My Store](#my-store)                         |
| `Account.getUserData`             | none                                         | The link `ss://userinfo`                      |
| `Account.getUserDataWithNickname` | nickname                                     | The gift popup, which cannot be opened        |
| `Account.unlockUserMusicContents` | `contentsCode`, `type`                       | Rows in `mc`, which is empty                  |
| `Account.changeMyMember`          | member code (int), `isProfileSetting` (bool) | Nothing in the client calls it                |

## 1. Currencies

### Balances in the login `user` object

| Currency           | Paid key      | Free key          | Top bar limit |
| ------------------ | ------------- | ----------------- | ------------- |
| Diamonds           | `diamond`     | `freeDiamond`     | 9,999,999     |
| Rhythm points (RP) | `rhythmPoint` | `freeRhythmPoint` | 999,999,999   |
| Headphones         | `headphone`   | `freeHeadphone`   | 99,999        |
| Dalcom coins       | `dalcomCoin`  | `freeDalcomCoin`  | 9,999,999     |

Three counters have no paid and free halves: `nicknameChanger`, `themeChanger` and the inventory pair `cardInvenExpandCount` and `maxCardInvenCount`.

- The client spends **paid first**, then free, for all four currencies (`UserControl.CalcDecrease`). The screen always shows both together.
- **Everything on our server is the free kind**, because nothing is sold for real money. The paid keys, both coins and `nicknameChanger` are always 0 (`players/PlayerView.ts`).
- Nobody caps a balance. The client adds whatever it is given, and the limits above only affect the display. The server has no cap either. All fields are 32-bit integers.
- `Wallet` writes every change to the `ledger` table with its reason. Without a balance in the replies, this is the only way to explain a difference.

### Correcting a balance

No reply carries a balance, and **no push corrects one**. `diamondStatus` `[paid, free]` is stored, but only the "not enough diamonds" text of the gift screen reads it, and the gift buttons are switched off.

Two things do replace the client's numbers:

- A new login. Any code that shows the generic popup, such as -1000, restarts the game and causes one.
- `Account.getUserData`, which the client calls when it opens the [link](#deleting-and-coupons) `ss://userinfo`. **Not built, so do not use the link.** The `result` would be `{"nickname":"PLAYER","user":{...}}`, with the complete login object in `user`, including `userType` and `specialUserCode`. The client reads it without checking the code.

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
- The superstar league takes 3 at once (`cmm` 15), so it can jump over 20 and leave the client with an old timestamp.

### On the server

`economy/headphones.ts` has the same function, and `Wallet.refillHeadphones` runs it with server time at login, before a song starts and before headphones are added.

- Whenever the player has 20 or more, it sets the time to now. So a spend that crosses 20 always starts the clock.
- It counts five seconds more than have passed. The two clocks are never exactly equal, and a refused start restarts the game.
- `Game.stageStart` and `Game.rehearsalStageStart` both take 1, also for a restart.
- **`isADFree` in `stageStart` is ignored.** It means "I watched an ad, so do not charge me", and a modified client can always send true.

## 3. Song rewards

### Rhythm points

`IngameScene.WriteResultData` works out a number and **never shows or uses it**. Only the `reward` list of `stageComplete` counts. [song-loop.md](song-loop.md) has the reply.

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
- The client then stores two parts: `ceil(s)` as the "level bonus", and `round(2 * s) - ceil(s)` as the "game money". Together they make about `2 * s`. For a challenge play both are 0.
- What the old server paid, `s` or `2 * s`, is unknown. **Ours pays `ceil(s)`** (`songs/scoring.ts`), and nothing for a rehearsal. A good hard play of 2,000,000 points gives 479 RP.

| Tag                           | Rule                                                                                                                                                              |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `clearReward`                 | The amount above                                                                                                                                                  |
| `leagueBonus`                 | `lwi.rate` of the player's weekly league class: 1.0 for class 0, up to 1.8 for class 8. The texts say 10% to 80%. We pay `clearReward * (rate - 1)`, rounded down |
| `anniversaryBonus`            | Not sent. The table is set to raise the score instead, see below                                                                                                  |
| `burningTime`, `combackBonus` | Not sent. They were server events, and the rules are not in any table                                                                                             |

A bonus tag only works together with `clearReward`, because the client adds it to that entry. It credits the sum of all of them when the popup closes.

**Diamonds** for songs are ours. The admin panel sets how many. They go to the mailbox, added up in one message, because the result screen only credits rhythm points.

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
  - A second bonus adds a percentage of the first: entry `n` of the list in `gcd` 38, counted from 1, where `n` is the number of cards of that theme. For 11 cards that is 24%, and for 12 it is 27%.
  - The most a deck can get is 620,000 with 11 members, and 635,000 with 12.
- With every note super perfect and full rave on hard, a normal S5 deck of one theme reaches about 3.3 million, a normal R50 deck 6.5 million and a prism R50 deck 7.0 million.

### Which results we believe

`songs/Songs.ts` compares each result with what it stored at the start: the song, the difficulty and the deck.

| Check   | Rule                                                                                                                                         |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Session | Exists and belongs to the player. A finished one gets the stored reply again, and pays nothing                                               |
| Time    | At least 90% of the song's length since the start                                                                                            |
| Counts  | None negative, and `miss + good + perfect + super <= noteCount`                                                                              |
| Score   | At most `1.1 * (620000 + 10000 * (3 + best) / noteCount * difficulty * (0.5 * good + perfect + 2 * super + 0.9 * hits))`, see `highestScore` |

- `best` is the highest `score` among the cards equipped at the start, and `hits` is good plus perfect plus super. The factor 1.1 covers an anniversary, birthdays and a deck of 12.
- **A result that is too early, too high or has too many notes still gets code 1000**, with `"reward":[]`. A refusal would restart the game, which would punish honest players if a check is wrong. The play is stored with the reason, logged, and never counts.
- An unknown play and negative numbers get -1000.
- The highest combo is not compared with the note count, because combo keeps rising during holds.
- The last parameter of `stageComplete` is not checked. Its `o` should each be a card of the deck or -1, and `start` plus all its `s` should give the score, within 2 points, when no anniversary applies.
- **`noteCount` comes from the chart.** `msd` is wrong for 21 of the 291 original charts: all of 7003, 21002, 22001, 23001 and 23002, easy and normal of 24001 and 24002, 1004 easy and 3005 hard. `sslo build tables` counts them again. The client counts every event on a lane the mode uses, whatever its `objectId`. Stars use the same number.

This proves a score is possible, not that it was played.

## 4. The shop screen

### How it opens

| From                                        | Tab                               |
| ------------------------------------------- | --------------------------------- |
| Lobby shop button                           | Home                              |
| "+" next to headphones, RP, diamonds, coins | Headphones, RP, Diamonds, Special |
| Card book, inventory                        | Card packs                        |
| "Not enough" popups                         | The matching currency             |
| Links such as `ss://store?menu=2000`        | That tab                          |

Opening sends `Store.getStoreCardPackPoint` with `false`, and `Account.getMyLobbyBgList` right after it, without waiting. `Store.getLimitedBuyCount` follows the reply to the first one, unless a `limitedRecommendStore` push arrived in the last 60 seconds. If `getMyLobbyBgList` fails, the client closes the shop (`StoreAssist.Close`). The other two cannot block it.

### Which tabs show

A tab is in the section of its `tabGroup`, and its `storeType`, the kind, says what the client fills it with: everything of that kind that has the tab's number as its `storeMenuID`. The two do not depend on each other, and no number is fixed in the code. So we can add tabs to any section, with a name of ours, and one kind can be in several sections (**seen live** with [7003](#recommended-offers)).

The client **ignores the dates of a tab** (`displayStartAt`, `displayEndAt`), which only affect banners. A tab shows if `smp.unLock` is true. Tabs of kinds 1, 3, 7 and 9 also need something on sale (`StoreMenuControl.HasChildStoreItem`).

| Tab                                 | Kind | Today                                                                                                 |
| ----------------------------------- | ---- | ----------------------------------------------------------------------------------------------------- |
| 0 Home                              | 0    | Shows, but empty: its only banner (`shomep`) has ended                                                |
| 101 to 103 Recommended              | 1    | 101 shows while a limited theme is on, 102 with a pass, 103 with another [offer](#recommended-offers) |
| 2000 Premium packs, 2001 Card packs | 3    | See [cards.md](cards.md#3-card-packs)                                                                 |
| 3000 Diamonds                       | 2    | Shows, but empty: nothing is sold for real money                                                      |
| 3001 RP, 3002 Headphones            | 4, 5 | 6 products each                                                                                       |
| 4000 Special                        | 7    | The theme exchanger                                                                                   |
| 4001 to 4003 Special                | 7    | Locked                                                                                                |
| 6000 My Store                       | 8    | Locked, and its event ended in 2021                                                                   |
| 7000 Free wallpaper                 | 9    | Those that everyone has                                                                               |
| 7001 Event wallpaper                | 9    | Those that are only rewards                                                                           |
| 7002 Normal wallpaper               | 9    | Ours, while a [wallpaper](#lobby-wallpapers) is for sale                                              |
| 7003 Wallpaper Sets                 | 1    | Ours, while there is an [offer](#recommended-offers) with only wallpapers                             |
| 8000 Artist pack                    | 10   | All packs. One that is off sale is locked, unless the player has it                                   |
| 9000 Inventory                      | 6    | See [cards.md](cards.md#7-inventory-space)                                                            |
| 10000 Pop-up shop                   | 11   | Locked. It showed, but tapping it did nothing                                                         |

### Real money

These six calls start a real purchase:

- `Store.buyDiamondBegin`, `buyRecommendItemBegin`, `buyLobbyBgItemBegin`, `buyArtistPackBegin`: `[uid, token, code, clientVersion, channel]`
- `Store.buyPopupStoreBegin`: `[uid, token, code, channel]`
- `StarPass.buyPremiumPassBegin`: `[uid, token, starPassCode, clientVersion, channel]`

The client contacts Google or Apple only if the reply succeeds **and** contains a purchase ID (`StoreControl.IAP_StartPurchase`). `shop/ShopCalls.ts` refuses all of them, and the matching `...Check` calls, which only follow a `Begin` that succeeded:

```json
{ "code": -6007, "result": null, "invoke": [] }
```

This shows a "purchase failed" popup and goes no further. It works whatever the tables say, and needs no change to the client. A test checks each call.

The premium side of a [star pass](star-passes.md#the-premium-pass) is sold for diamonds instead. Its row for real money has to be in `spi`, but its sale starts in the year 2100. A test checks that every published table is like that.

### Tables we change

The tables only decide what players see. `sslo build tables` changes them, and [the admin panel](server.md#what-the-admin-panel-publishes) adds prices, limited packs, offers, wallpapers, profile pictures and artist packs.

**Why a locked diamond tab hangs:** `StoreAssist.Start` first shows the loading indicator, then looks up the tab for the requested kind. A locked tab is not in that lookup, so it throws and the indicator stays. The Special kind has the same problem, and the "+" for coins and the "not enough theme changers" popup use it. Inside the shop there is a fallback to Home, so only opening it from outside hangs.

| Table           | Change                                           | Effect                                                |
| --------------- | ------------------------------------------------ | ----------------------------------------------------- |
| `smp` 3000      | `unLock` true                                    | The "+" opens the shop instead of hanging             |
| `dis`, all rows | `sellStartAt` in the year 2100, `sellEndAt` null | No diamond product is ever shown                      |
| `smp` 4000      | `unLock` true                                    | The "+" for coins opens the shop                      |
| `dcs`, 1 to 16  | `sellStartAt` in the year 2100, `sellEndAt` null | Only the theme exchanger is on sale                   |
| `dcs` 0         | `paymentIcon1` 608                               | Its price shows the diamond icon                      |
| `smp` 10000     | `unLock` false                                   | Removes the dead pop-up tab. Nothing opens it by kind |

- `sts` stays as it is, and so do the original rows of `rcs` and `spi`, because all of them have ended. Never extend a row that has a `sku`.
- **Product names in `spi` have to be different and never null.** The game stops at login otherwise.
- Never lock 3001 or 3002. They are opened by kind as well.
- The rows of `dis` have to stay. Their product names are also sent to the billing library at login, and login waits for its answer. What it does with no products at all is **unconfirmed**.
- If the panel takes the theme exchanger off sale, tab 4000 is empty and disappears. The "+" for coins does not hang then, because the lookup only needs `unLock`. What it opens is **unconfirmed**. The "+" for diamonds opens Home, with three lines of text over each other which say that there are no offers (**seen live**).

## 5. Purchases with game currency

### Rules shared by all of them

1. The client checks its own balance, asks for confirmation and sends the call.
2. On success it takes the price in **its own table** from its own balance, paid first.
3. It credits the rewards when the reward popup closes.

The panel can change prices while someone is playing. `LiveContent.priceOf` compares the price now with the one at the player's login, and answers -6007 if they differ or if the product is off sale. `LiveContent.findSale` does the same for wallpapers, artist packs and offers, and also compares what is in an offer.

What the shop does with a refusal (`StoreAssist.OpenBuyResultPopup`):

| Code                                   | Effect                                                                  | We send it for                |
| -------------------------------------- | ----------------------------------------------------------------------- | ----------------------------- |
| -6001, -6004                           | Goes to the diamond or RP tab                                           | Not enough diamonds or RP     |
| -6007                                  | "The Shop is updated with new offers"                                   | Not on sale, or another price |
| -6031                                  | Returns to the shop                                                     | Never                         |
| Other codes of the pass-through list   | "The purchase could not be completed. Please check your network status" | -6018 over the daily limit    |
| Codes outside that list, such as -1000 | Generic popup, then a restart                                           | Wrong parameters              |

None of these hangs.

**Prices are in different units per table.** `hps`, `rps` and `ces` have no currency column and always cost diamonds. `dcs.payment1` uses reward categories (4 and 9 diamonds, 5 and 10 RP). `ats`, `mse`, `rcs` and `prd` use another list: 1 and 2 diamonds, 3 and 4 RP.

`buyHeadphone`, `buyRhythmPoint` and `buyCardPack` have a longer form for gifts, `[uid, token, code, targetUserID, message]`. It cannot be reached, because every purchase popup switches its gift button off in code (`isGift`). The server refuses any extra parameter.

### `Store.buyHeadphone` and `Store.buyRhythmPoint`, params `[uid, token, code]`

| `hps` code | Headphones | Diamonds |     | `rps` code | RP               | Diamonds |
| ---------- | ---------- | -------- | --- | ---------- | ---------------- | -------- |
| 0          | 10         | 5        |     | 0          | 5,000            | 10       |
| 1          | 20         | 10       |     | 1          | 10,000           | 20       |
| 2          | 40         | 20       |     | 2          | 25,000           | 50       |
| 3          | 60 + 10    | 30       |     | 3          | 50,000 + 2,500   | 100      |
| 4          | 100 + 20   | 50       |     | 4          | 150,000 + 11,250 | 300      |
| 5          | 200 + 75   | 100      |     | 5          | 250,000 + 25,000 | 500      |

No row has a limit or an end date. The prices are the original ones, and the panel can change them.

```json
{
  "code": 1000,
  "result": [
    { "tag": "buyHeadphone", "item": 11, "quantity": 70, "context": [], "providableItemCode": 0 }
  ],
  "invoke": []
}
```

- We send the quantity and the bonus together, as the free kind (`item` 11 or 10). The original probably sent the quantity as paid, because `hps.itemCategory` is 6. Players cannot tell the difference.
- `[]` is the smallest valid result. The player pays and gets nothing on screen.
- The tag is free text here. The original value is unknown.
- Buying headphones can lift the total above 20, which pauses the recharge, as on the client.

### Artist packs

A pack has the voice and the handwriting of an artist. The original game has 11, for 500 diamonds each, and none for Chuu. Staff change them in the panel, and make new ones. [new-content.md](new-content.md#an-artist-pack) says what one needs.

`atp` holds the packs. `ats` is the shop, with three rows per pack, one for each `targetDevice`: 0 none, 1 iOS, 2 Android. All cost the same, and `code` is three times the pack plus the device. **Ownership goes by `artistPackID`, not by `code`.** New packs start at 1,001.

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
- -6056 shows "already owned". -6001 and -6004 go to the currency tab. Others return to the shop without a message.
- -6007 is for a pack that is off sale, or has another price since the login.

**A pack without a voice or without handwriting** never existed in the original game, but both work. **Seen live** on 2026-12-25: one with only handwriting from the shop to the result of a song, and one with only a voice up to the choice of a song:

- `voiceUse` false turns off all clips, and `signatureUse` false keeps the normal buttons. In the shop, the pack only has the sign for what it has. If a player switches to a pack without handwriting, the lobby shows the old "Ready" until they enter it again.
- An empty list of clips is safe, except for `voicePreview`: the window in the shop always has the button to listen, and stops with an error without a clip (read from its code). So a pack without one gets silence, from `/cdn/custom/silence.ogg`.
- The client downloads the clips when a player switches a pack on.

**A pack that is off sale has an end in the past** (`SellEndAt`). The shop locks it with "Now Closed". Players who have it can still switch it on and off, also after a restart (**seen live**). **Never use a start in the future for this,** as for other products: the list then hides the pack from its owners too, and jumps back to its beginning every second, so that nobody can scroll through it (**seen live**). The reason is in `ArtistPackView`. Its `Refresh` hides every pack that starts later, and its `Update` shows those without an end again.

`Store.getMyArtistPack` returns the same context objects as a list, or `[]`.

`Store.equipArtistPack` `[uid, token, artistPackID, isEquip]`: the client sets `user.artistPack` to the ID, or to -1. We send null at login when none is on. A pack the player does not own is refused with -5110, which has its own message.

### Special items

Only the theme exchanger is on sale, without a limit. The server cannot deliver the others, and refuses them with -6007.

| `dcs`   | Item                                 | Reward `item` | Diamonds                      | `buyCount`    |
| ------- | ------------------------------------ | ------------- | ----------------------------- | ------------- |
| 0       | Theme exchanger                      | 14            | 1,800                         | 0, no limit   |
| 1       | 100% power-up card, per day          | 15            | 2,500                         | 1             |
| 2 to 6  | Card selector R, S, A, B, C, per day | 16            | 2,700, 1,400, 800, 400, 200   | 3, 3, 3, 5, 5 |
| 7 to 16 | Artist and group vouchers            | 32, 33        | Not sold, they are spent here | 0             |

- `onedaySell` makes `buyCount` a daily limit.
- `payment2` and `price2` are a second price paid **on top of** the first. No row uses them.
- Tickets are counted by `Store.getConsumableItemCount` at login: `[{"category":16,"code":0,"count":1}]`. `code` is `dcs.ItemDetailCode`. We send `[]`.
- `Store.selectItem` `[uid, token, storeCode, code]` spends tickets and returns the card. From `StoreAssist.OnUseSpecial` the player first picks a group. A selector (16) then opens the list of cards, and `code` is the card. A voucher (32, 33) opens the tickets, and `code` is the group. The cost of vouchers is in `gcd` 200 to 209. -6038 has its own message. The client needs a ticket from `getConsumableItemCount` to get there.

### Recommended offers

All rows of `rcs` have ended. The server adds two for each scheduled limited theme that is not over: ten cards, and one card with a daily limit (`content/shopTables.ts`). Buying them works in the game, **seen live**. [cards.md](cards.md#limited-packs) says what is in them.

- Ours are copies of the original offers, with a code from 10,000 on, in tab 101, with new dates and prices. The code has to fit into 16 bits.
- **Premium [star passes](star-passes.md#the-premium-pass)** are offers as well, with a code from 2,000 on, in tab 102. Each player can buy one once (`buyCount` 1 without `onedaySell`). **Seen live** on December 25, 2026.
- **`sellType` 2, or any row with a `sku`, is a real-money offer.** Ours have `sku` null and `sellType` 0.
- `paymentType` 1 is diamonds, 3 is RP. The price is `price`, rounded.
- `buyCount` is the limit per player, 0 for none. `onedaySell` makes it a daily limit.
- `sellType` 1 has a shared stock, `totalBuyCount`. Ours have none.
- `linkData` hides an offer until the player has bought one of the linked ones. Ours clear it, and `getPoint` and `pointReward`, which belonged to [a prize that ended](cards.md#points-and-pity).
- The client does not check the inventory for these, as it does for normal packs. Cards that do not fit [go to the mailbox](cards.md#when-it-is-full).

Before buying, the client calls `Store.checkDuplicateItem` `[uid, token, 6, code]`. For card packs and star passes we always answer:

```json
{ "code": 1000, "result": { "isAvailableToPurchase": true, "items": [] }, "invoke": [] }
```

Then `Store.buyRecommendItem` `[uid, token, code, stock]`. `stock` is the number the client last saw, and 0 for offers without one. The server ignores it.

**Offers of the panel** hold up to 10 wallpapers and sets of profile pictures, for diamonds or RP (`content/bundleTables.ts`, `shop/Bundles.ts`). They have codes from 20,001 on. One with only wallpapers is in tab 7003, "Wallpaper Sets", in the section of the wallpapers (**seen live** on 2026-12-26, also buying one). Any other is in tab 103, which is called "Special offer!" while there is one. Each player can buy one once, and then it says "SOLD OUT!", also after a restart. A second try gets -6018, "The purchase could not be completed". Buying them works in the game, **seen live** on 2026-12-25: for diamonds and RP, with nothing, some and all of it already there, and without enough diamonds. One with seven wallpapers shows them one after the other, **seen live** on 2026-12-26.

After the player confirms, the client asks `checkDuplicateItem`. If they have some of it already, it says what:

```json
{
  "code": 1000,
  "result": {
    "isAvailableToPurchase": false,
    "items": [
      {
        "objectID": 10001,
        "owner": 1,
        "profileCode": null,
        "bgCode": 10001,
        "createdAt": 1766534400000
      },
      {
        "objectID": 1012,
        "owner": 1,
        "profileCode": 1012,
        "bgCode": null,
        "createdAt": 1766534400000
      }
    ]
  },
  "invoke": []
}
```

- **With false and a list,** the client shows a notice with the names, and what the player gets instead: 30 diamonds for each picture and 400 for each wallpaper (`lcd` 186001001 to 186001007). It buys after "OK". With false and an empty list, it closes without a word.
- **Before the notice, it compares the price with the player's diamonds,** whatever the currency is. If they are not enough, it goes to the diamond tab. So the server only sends a list to players with at least that many. Others with an offer for RP buy without a notice. The text of every offer says what duplicates give.
- **Pictures need a name for the notice** (`prd.name`), and the original ones have none. Sets in an offer and new sets get one, such as "HEAT: HeeJin".
- The reply to the purchase has the diamonds for duplicates as well, as with any [prize](cards.md#9-the-reward-object).
- **If staff change or end an offer while somebody looks at it,** the notice still comes, and the purchase then gets -6007 with "The Shop is updated with new offers". It costs nothing.
- **An offer that costs less than its duplicates give** would pay owners. The panel warns about it.

A stock would come from a push, sent with the reply to `Store.getLimitedBuyCount`. That call has an empty parameter list, so it cannot identify the player. It is the only shop call without a player ID and token. We send no push:

```json
{ "method": "limitedRecommendStore", "params": [{ "storeCode": 1, "remainCount": 250 }] }
```

### Purchase counts and resets

`Store.getBuyCount` at login. We send a row for each single card of a limited theme, and for each premium star pass and offer that the player has bought. Only these have a limit:

```json
{
  "code": 1000,
  "result": [
    {
      "cardpackStoreCode": -1,
      "hpStoreCode": -1,
      "diamondStoreCode": -1,
      "rpStoreCode": -1,
      "specialStoreCode": -1,
      "recommendStoreCode": 10003,
      "buyCnt": 1
    }
  ],
  "invoke": []
}
```

- One row for each product, with **the five codes that do not apply set to -1**. A missing key is read as 0, which is a real product in every shop, and the first row for a code wins. `[]` is valid.
- A product with a limit shows as sold out when `buyCnt` reaches its `buyCount`. The client adds 1 to its own count after each purchase.
- **Daily limits reset at midnight Korean time.** If the shop is open then, the client calls `getBuyCount` and `getLimitedBuyCount` again. The server counts the purchases since midnight in the ledger.

### Lobby wallpapers

`lbg` holds the pictures and `lbs` how the shop lists them. Staff make new ones in the panel. The game calls them wallpapers on screen, and lobby backgrounds in its code.

| How players get it | Original ones | `sellType`                         | Tab                           |
| ------------------ | ------------- | ---------------------------------- | ----------------------------- |
| Free for everyone  | 1001 to 1011  | 3                                  | 7000 "Free Wallpaper"         |
| As a reward        | 1012 to 1076  | 2                                  | 7001 "Event Wallpaper"        |
| In the shop        | None          | 0, or 1 "Limited" if the sale ends | 7002 "Normal Wallpaper", ours |

`Account.getMyLobbyBgList` returns the free ones of the publication that the player logged in with, and then the ones the player got (table `collectibles`). The original free ones are also `gcd` 60007 (`DEFAULT_BG_LIST`):

```json
{ "code": 1000, "result": [{ "bgCode": 1001 }, { "bgCode": 1002 }], "invoke": [] }
```

- The client adds this list to what it has and never removes any.
- **A free one has to stay free,** because players may have it in their lobby. The panel does not let staff change that once it is published.

**`Store.buyLobbyBgItem` `[uid, token, code]`** sells one that is on sale. No original wallpaper was ever for sale, but the client can do it (`StoreAssist.OpenBGStoreBuyPopup`). **Seen live** on 2026-12-25, for diamonds and RP:

1. It checks the balance, asks, and sends the call. The result is ignored, so we send null.
2. After 1000 it calls `getMyLobbyBgList` again, takes `bgPrice` from its own balance, paid first, and shows the wallpaper.

- **Asking twice is safe.** Someone who has the wallpaper gets 1000 again, without a charge. An "already owned" would leave the client without the wallpaper it has paid for.
- -6001 and -6004 mean too few diamonds or RP. The client sees that by itself, and only says so. -6007 shows the "updated" popup, for one that is not on sale or has another price since the login (**seen live**). -5108 and -5109 open popup 97, whose text is only "OK" here. Other codes close the popup silently.

**Rows of `lbs`** (`content/wallpaperTables.ts`):

- `code` and `lobbyBgID` have to be the same, because the game finds each by the other's number. Both have 16 bits. Ours start at 10,001.
- `paymentCategory` uses reward numbers: 9 for diamonds, 10 for RP. **`bgSku` has to be null.** A row with one is for real money.
- **Type 2 needs an `eventManagementID` that exists,** or the game stops. Ours lead to the event or star pass that gives the wallpaper while it is on or planned, with its dates and a button (`isLink`). This also goes for original wallpapers. Otherwise the row names event 122, which ended long ago, without a button. If a wallpaper is in an offer that is on or planned, its button says "Part of a Set", and its window which set and where that is in the shop (**seen live**). The "EVENT" sign stays, because it comes with type 2. Both kinds of windows and the button are **seen live**. The button still works if staff ended the event meanwhile, and does nothing before the event begins.
- **The game's own names** begin with "[Event]" or "[Free]". If players get an original wallpaper in another way now, it has our name.
- A row that starts in the future is hidden, also from players who own the wallpaper. One that has ended gets a lock at once, with "Limited Offer" in the list and "Expired" in its window (**seen live**). Somebody who has the purchase window open at that moment gets -6007.
- The newest one is first. `orderIndex` can be negative.
- Tab 7002 is a copy of 7001 with the game's own name for it. It is only there while something is for sale.

### My Store

A daily list of random offers. It is locked, and `msI` ended in 2021, so `Store.getMyStoreInfo` is not called. The server would answer -6050. To bring it back, unlock `smp` 6000, extend `msI` 0 and build this:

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
- `resetMyStoreList` sends the resets used so far, and the client only reads `storeList` from the reply. -6053 fits a wrong number, and -6055 too many.
- `buyMyStore` sends the `objectID` of the offer. -6050, -6051 and -6054 mean "ended", "sold out" and "not today's list".

## 6. Mailbox

`mail/Mailbox.ts` keeps the messages and `mail/MailCalls.ts` answers the calls. A message comes from a reward whose cards did not fit, a [star pass that is over](star-passes.md#after-the-end), a choice between cards, diamonds for songs, the gift for signing up with an ID, a new member's first card, or a gift from the admin panel.

### Opening it

`MessageAssist` reads the ad settings without a null check. If `Promotion.getAdminInfo` had no entry with code 2, opening the mailbox would throw. We send all nine, switched off:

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

Codes: 1 lobby, 2 mailbox, 3 song reward, 4 schedule, 5 offer wall, 6 and 7 free packs, 8 free play, 9 card refresh. The example is shortened to two. The rewards for ads, `Promotion.provideAdminReward` and `Game.provideRewardAgain`, are refused with -9007.

The client loads the mailbox when the lobby or the box opens, after taking something, and before a reward popup if new mail was pushed. Each time it calls `PostBox.pullNoticeMessage` `[uid, token, version]`, and after it succeeds, `PostBox.getMessageList`. The limit of once every 300 seconds (`gcd` 21001) never applies, because every caller forces a refresh.

```json
{ "code": 1000, "result": { "simpleNotice": [], "version": 0 }, "invoke": [] }
```

We never send scrolling notices. One would be `{"code":1,"commentKR":"","commentEN":"Hello","intervalTime":60,"isEnable":true,"startAt":null,"endAt":null}`, applied only when `version` differs from the client's.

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
      "type": 3,
      "subject": "Sign-up gift",
      "description": "Thank you for signing up with an ID.",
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
| `provideItemSub`          | Extra text for the item name: the grade letter for single cards and choices                   |
| `sender`                  | Null shows the operator's name                                                                |
| `type`                    | Icon: 0 card, 1 notice, 2 event, 3 gift. We send 0 and 3                                      |
| `subject`, `description`  | **Never null.** Plain text, or `Locale@<lcd code>`. If one uses `Locale@`, the other must too |
| `status`                  | 0 new, 1 opened, 2 deleted, 3 expired. The client never uses it                               |
| `expiredAt`               | Shown, and checked, **only if `isLimited` is true**, which ours always are                    |

- `Locale@1` as the subject means cards that did not fit. The client recognises the message by it, and we [do not use it](cards.md#when-it-is-full).
- `description` can be JSON with `text`, `image` (a URL) and `href`. The link opens when the image is tapped, and can be an `ss://` link.
- One message carries one kind of reward, and ours all have one.
- The client has no name for profile pictures (27) and boxes (28), and shows "<Message>" for them (**seen live**). The subject has to say what is inside.
- Every message in the list is shown, so the server leaves out taken and expired ones, and [mail with cards the player's game does not know yet](server.md#what-the-admin-panel-publishes).
- **Mail is kept for 30 days**, the time the shop texts give for point rewards. The panel can choose another time for its gifts. Taken mail is deleted when it expires, and 30 days after it was taken at the latest (`Cleanup.ts`).
- To mark new mail, the server pushes `{"method":"sendCardPackInPostBox","params":[]}` with the reply. It works for all rewards, not only packs.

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
- For cards, the client first checks that `quantity` more fit. If not, it shows "Your card inventory is full" and does not call the server.
- -7010 shows the same popup. Apart from choices, it only comes when the client counts fewer cards than the server. A pack that was not opened yet is opened by then, and stays in the message with the cards it had. Every other pass-through code does nothing visible, which suits a message that is already gone or expired. We send -6009 for that.
- `isLimited` only repeats the flag of the message. The server ignores it.

`PostBox.takeAttachmentAll` `[uid, token]` returns everything taken, with the same tag and each currency merged into one entry. It takes the oldest first, and leaves behind cards that do not fit. If nothing fits, the answer is -7010. -5106 would be the same for tickets. The client makes this call without checking the inventory.

**Seen live** on 2026-12-25: cards, premium, limited and prism packs, power-up cards, wallpapers and pictures, one by one and with "Receive All". Also a pack that did not fit and came later with the same cards, and a wallpaper and pictures that the player already had.

### Messages with a choice

The player picks one of several cards. The game has three systems for this, `item` 16, 62 and 95, each with a push of its own. We only use the newest, **95**, because the server decides the list of cards there. `Rewards.offer` and `Rewards.pick` hold the rules.

1. The message has `provideItem` 95. A [prize](cards.md#prizes) of the kind `card_choice` sends it, with the game's own name and explanation as its text.
2. `PostBox.takeAttachment` returns no reward, and pushes `eventSelectCard`. **The message stays.** Without a free place in the inventory, it answers -7010 instead.
3. The client shows the albums that have a card to choose, then the cards of one album.
4. `PostBox.takeAttachmentSelectItem` `[uid, token, messageID, cardCode, isLimited]` returns the card as a reward. Now the message is gone.

```json
{
  "code": 1000,
  "result": [],
  "invoke": [
    {
      "method": "eventSelectCard",
      "params": [
        "{\"grade\":4,\"groupList\":null,\"themeList\":null,\"cardList\":[\"1034\"],\"artist\":null,\"groupLimited\":true,\"itemCode\":30055}"
      ]
    }
  ]
}
```

**Seen live** on 2026-12-25, with choice 30055: "Select later", picking a card, and a full inventory.

- **`result` has no entry with `item` 95 here.** With one, the client first shows a popup that says to look in the message box, although the player is there already.
- **The parameter of the push is a JSON string.** `itemCode` is a row of `smesc`, which has the name, the explanation and the picture. The client throws if it is missing. `cardType` of the row filters the cards: 0 all, 1 normal, 2 prism.
- **`cardList`** has the codes of all cards to choose from, as text. `groupList`, `themeList` and `artist` would narrow it down further, and null means no limit. Without `groupLimited`, the client leaves out limited themes.
- **Why the message stays:** the popup has a button "Select later", and the texts say "Make sure to use before the message expires". The client also loads the list of messages again before it opens the choice. That the original did the same is **unconfirmed**.
- `packages/content/src/selectors.ts` lists the choices we give. All of them are between the limited themes that the player's game knows. Some texts say "except the latest" or "Event Theme not included", but ours leave nothing out.
- A card that was not offered is refused with -1000, a second pick with -6009, and one without room with -7010. **The client closes the choice without a word for all of them**, so the room is checked in step 2 already.
- `takeAttachmentAll` leaves these messages behind. The client does not count them as claimable either.
- As a reward in any other reply, 95 only shows the picture, the name and "The items you have acquired are available in message box." `providableItemCode` is the row of `smesc` then. Four of the pictures are lost, and we use [similar ones](patches.md#data-tables).

The other two are not built: 16 is a card selector (`scd`) with the push `selectCardAvailable`, and 62 belonged to [point rewards](cards.md#points-and-pity), with `limitedSelectCard`.

### Deleting and coupons

- `PostBox.delete` `[uid, token, messageID]` cannot be reached. A message shows either "take" or "delete", and ours all have a reward to take. The server answers 1000 and deletes nothing.
- `Account.checkQRCodeCouponUseAndProvide` `[uid, token, coupon]` is only sent when the app is opened from a Firebase link with `qr_code_coupon`. The server refuses it with -3120, "QR code reward acquisition failed." 1000 would show "QR code reward has been obtained. Please check in the message box.", so the reward would go there. -5118 means "already obtained".
- `Account.requestReward` `[uid, token, "sso"]` is only sent from the link `ss://reward?type=sso`, which no table contains. Dalcomsoft's own "My game" page probably had it (**unconfirmed**). The server answers -3120, and nothing is shown.

`ss://` links work in mailbox messages, [news banners](news.md#links), and mission and event rows. Pages in the game's web view can open them too, but only with an encrypted `ss_protocol_unity` message (`WebviewSuperStar.ProcessUriData`).

## 7. Profile

`profile/Profile.ts` holds the rules, and `players/WordFilter.ts` checks names and messages.

### Nickname

1. `Account.isValidNickname` `[uid, token, name]`: 1000, -5000 taken, -5001 not allowed.
2. The client asks for confirmation, then calls `Account.changeNickname` with the same parameters and codes.
3. On success it uses one `nicknameChanger` if it has any, otherwise 50 diamonds (`gcd` 7), paid first. Ours never have any, so the server always charges 50.

- Any other code shows the generic popup and restarts.
- Length: 2 to 12 UTF-16 units (`gcd` 10201, 10202), no spaces.
- Characters: the ranges in `icd`, which are printable ASCII, Korean and a few full-width marks. Blocked words are in `wfd`. The client filters both, and the server checks them again. It also refuses `<` and `>`, because the game draws tags such as `<size=99>` as formatting.
- Names are unique without regard to case. `changeNickname` checks again, because another player can take the name in between.
- **`LeagueWeekly.getRank` must use the new name at once.** The client finds its own entry by ID and name, and hangs without it.

### Profile picture

`Account.changeProfileImage` `[uid, token, code]` sets `user.profileImage`.

- `prd` has 753 original pictures. The 111 with `eventType` 0 are free for everyone. The other 642 are locked unless `Account.getBuyProfileImage` lists them: `[1012,1013]`. The server sends the ones the player got, and refuses the others with -1000.
- The locked ones were part of paid theme packages, star passes and birthday events. `eventType` is the number of the set, and players get a whole set as a [prize](cards.md#prizes). **Seen live** on 2026-12-25: only the pictures of the received sets are unlocked, and the chosen one is still there after a restart.
- **Sets** are made in the panel. Each belongs to one album, with one picture at most for each member. New sets and pictures have numbers from 50,001 on. An album is only in the list of the profile if it has pictures. **Seen live** on 2026-12-25: a new set, chosen on the profile, in the lobby and in the ranking. The original names of the sets are in `cpy`, which has the same numbers, such as "HEAT Profile Package Offer". The game itself never shows the name of a set.
- The game downloads all pictures when it starts. They are 122 × 122, as a circle on transparent.
- `Account.buyProfileImage` is never sent. The client only does it for a picture with `purchase` 1 and `eventType` 0, whatever its price, and all have `purchase` 0.
- The client also sends `changeProfileImage` by itself at login, if the player's league row shows a picture of a group that is not available. It then takes the first picture.
- -5101 and -5102 have fitting names, but restart the game like -1000.

### Backgrounds in the lobby

`Account.changeLobbyBgList` `[uid, token, code, equip]` adds or removes one background from the slideshow, `user.equipedLobbyBgList`. That is a list of numbers, such as `[1001,1002]`. `user.myLobbyBg` is one number or null, and always null from us.

- The server only accepts backgrounds that the player has. The same goes for the one on the profile.
- The limit is `gcd` 60010, which is 11 in our tables and 100 in the fan build's. With 11, the client turns off its button, so our answer -5111 for a twelfth is only a safeguard.
- A picture or a wallpaper that another player shows, but this game does not know yet, is safe. The profile and the ranking show a grey figure, and the place for the wallpaper is empty (**seen live**).
- A wallpaper that the player got as a prize or from an [offer](#recommended-offers) is in the shop under "Lobby Wallpaper" > "Event Wallpaper". That page also shows the ones they do not have, and "Collected" at the top right hides those. The picture's window has the button "Apply Wallpaper". **Seen live** on 2026-12-26, and a prize is still in the lobby after a restart.
- The client never removes the last one. If the list is empty, it equips the first default background by itself and makes this call.
- `Account.changeMyLobbyBg` `[uid, token, code]` is only sent by the profile step of the lobby tutorial, which our login skips (`tutorialStep` 1). It replaces the whole list with that one background.

### `Account.changeMyInfo`, params `[uid, token, category, number, text]`

| `category` | Name in the client     | `number`                                | `text`                                  |
| ---------- | ---------------------- | --------------------------------------- | --------------------------------------- |
| 0          | `InfoPopupTopColor`    | -2                                      | colour as `rrggbb`, lower case, or `""` |
| 1          | `InfoPopupBottomColor` | -2                                      | same                                    |
| 2          | `LeaderCard`           | `objectID` of the card, **-1 to clear** | null                                    |
| 3          | `LeaderTheme`          | theme code, -1 to clear                 | null                                    |
| 4          | `LeaderBackground`     | background code, -1 to clear            | null                                    |
| 5          | `StatusMsg`            | -2                                      | 1 to 40 characters                      |

- -2 only means "not used".
- Confirming the colour popup sends category 0 and then 1, even if only one changed. A colour that was never chosen is sent as `""`.
- `result` is never read. The code must be exactly 1000. The client then changes its own copy: for a card it takes the code, grade and level from its inventory.
- **-5116** shows "Please try again after removing any filtered words" for the status message. We send it for blocked words and a wrong length.
- For everything else we send -1000. Pass-through codes do not hang: categories 0, 1, 2 and 5 show an error popup and restart the game, and 3 and 4 show nothing and keep the setting. The client also defines -5112 (wrong type), -5113 (wrong value), -5114 (same value) and -5115 (not owned), but treats them like any other.

### `Account.getMyInfo`, params `[uid, token, targetUserID]`

The same reply is used at login for the player, and later for other players.

```json
{
  "code": 1000,
  "result": {
    "uiColorTop": "1a2b3c",
    "uiColorBottom": null,
    "repCardInfo": { "cardObejctID": 101, "cardID": 1001, "cardGrade": 0, "cardLevel": 2 },
    "repThemeCode": 1001,
    "repThemeCardList": [{ "cardObejctID": 101, "cardID": 1001, "cardGrade": 0, "cardLevel": 2 }],
    "repLobbyBgCode": null,
    "stateMsg": "Hello"
  },
  "invoke": []
}
```

| Key                           | Type           | Own profile                                                            | Other players                                       |
| ----------------------------- | -------------- | ---------------------------------------------------------------------- | --------------------------------------------------- |
| `repCardInfo`                 | object or null | **only `cardObejctID` is used**, and the card comes from the inventory | only `cardID`, `cardGrade` and `cardLevel` are used |
| `repThemeCode`                | int or null    | theme shown                                                            | same                                                |
| `repThemeCardList`            | list or null   | not used, the inventory is                                             | best cards of that theme                            |
| `repLobbyBgCode`              | short or null  | background shown                                                       | same                                                |
| `uiColorTop`, `uiColorBottom` | string or null | black if empty                                                         | same                                                |
| `stateMsg`                    | string or null | empty if null                                                          | same                                                |

- **`cardObejctID` is spelled that way.** It is a long. The other three are ints.
- Every key can be null or missing, so `{}` is the smallest valid result. A null `result` throws, and login hangs.
- Nickname, profile picture and the rest come from other calls.
- `repThemeCardList` needs one card for each member the player owns in the favourite theme. The client keeps the best for each member, by grade, level and then prism, and draws the others as not owned. An unknown `cardID` is skipped, but a null entry throws.
- At login, any code except 1000 makes the login fail. For another player, a pass-through code, such as -5002, leaves the popup without these details.

### The favourite card

This is category 2 above. The client calls it "Favorite Card" on screen and `LeaderCard` or `repCardInfo` in code. It is **separate from `user.leaderCard`**, which follows the last song played.

- It cannot be sold or used as a material, on the client and on the server. Any card the player owns can be chosen, except power-up cards.
- The server stores only the `objectID`, and builds the rest on every read. The card changes with upgrades and theme changes, and the client does not send the choice again.
- If the card is deleted, the database clears the choice. The client shows an empty slot for an `objectID` that is not in its inventory, without an error.

### Finding other players

`Account.searchUser` `[uid, token, nickname]`, from the search button on the profile:

```json
{
  "code": 1000,
  "result": [{ "objectID": 2, "profileImage": null, "leagueWeeklyID": null, "nickname": "OTHER" }],
  "invoke": []
}
```

- The server matches the start of the name without regard to case, and returns at most 20 players. It needs 2 to 12 characters. The client only sends names of a valid length, without spaces or symbols.
- `[]` shows "No result found." It must be an array. Any other code than 1000 shows the generic popup and restarts the game.
- The client moves an exact match to the top. Tapping a player opens their profile with `Game.getUserInfo`, see [missions.md](missions.md).

### Others

- **Language:** `Account.changeLanguage` `[uid, token, language]`. A pass-through code would leave the language as it was.
- **Song pictures and videos:** `Account.getUserMusicContentsStatus` returns `[]`, because both tables for it (`mc`, `mct`) are empty. It must be an array. A row would be `{"contentsCode":1,"type":1,"status":2,"tabCode":1}`: `contentsCode` is a row of `mc`, `type` is 1 picture or 2 video, and `status` is 0 locked, 1 can be claimed, 2 owned.
- **Favourite songs and groups:** `Game.setFavorites` in [song-loop.md](song-loop.md), and `CardBook.setFavoriteGroup` in [cards.md](cards.md#favourite-groups).

## 8. Which calls can safely run twice

After a timeout the client offers to send the same call again, with nothing to mark it as a repeat.

| Call                                                                                                    | Second run                                                              |
| ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `buyCardPack`, `buyRecommendItem`, `buyHeadphone`, `buyRhythmPoint`, `buySpecialItem`, `buyInvenExpand` | **Buys twice.** This is a [known limit](server.md#known-limits)         |
| `Promotion.playGotcha`                                                                                  | Opens a second box, if the player can pay for it. A free one gets -1000 |
| `changeTheme`                                                                                           | Changes the theme again, for another theme exchanger                    |
| `stageStart`                                                                                            | Costs a second headphone, and the first session never completes         |
| `stageComplete`                                                                                         | Gets the same reply, and pays nothing new                               |
| `changeNickname`                                                                                        | 1000, without a charge                                                  |
| `buyArtistPack`                                                                                         | -6056, already owned                                                    |
| `buyLobbyBgItem`                                                                                        | 1000, without a charge                                                  |
| `buyRecommendItem` for a star pass or an [offer](#recommended-offers)                                   | -6018, bought already                                                   |
| `takeAttachment`, `takeAttachmentAll`, `takeAttachmentSelectItem`                                       | Nothing, the message is gone                                            |
| `intensify`, `upgrade`, `sell`, `sells`                                                                 | -1000, because the cards are gone. The restart shows the real result    |
| `CardBook.getReward`                                                                                    | -1000, because it is no longer the next one                             |

After a refused repeat of a call that worked, the player misses the popup, and may see the old balance until the next login.

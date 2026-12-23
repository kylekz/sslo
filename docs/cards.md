# Cards: packs, upgrading, selling and the card book

What a replacement server must do for everything that creates, changes or removes a card.
Everything here is read from `libil2cpp.so` and the tables in `work/fan/bundle/master`. Nothing in this document has been seen live yet.

- **Unconfirmed** marks what is inferred rather than read.
- **Default** marks a value the original game never exposed. It is our proposal, with the reasoning, and is safe to change.

The general response rules are in [boot-flow.md](boot-flow.md), and decks are in [song-loop.md](song-loop.md). `uid` and `token` are the first two parameters of every call. Tables are named by their short file name, such as `cid` for `cid.json`.

## Calls at a glance

Some wire names differ from the C# names in [api.md](api.md).

| Wire name                     | Params after `uid, token`                             | `result`                                      |
| ----------------------------- | ----------------------------------------------------- | --------------------------------------------- |
| `Store.buyCardPack`           | `code`                                                | list of rewards                               |
| `Store.buyInvenExpand`        | none                                                  | ignored                                       |
| `Store.getStoreCardPackPoint` | `loginState` (bool)                                   | list, `[]` today                              |
| `Store.getPointReward`        | `code`, `cardCode` or null                            | list of rewards                               |
| `Store.selectItem`            | `storeCode`, card code or group code                  | list of rewards                               |
| `CardInventory.intensify`     | `objectID`, `"[2,3]"`, `probabilityRate`, `priceRate` | see [Upgrading](#4-upgrading)                 |
| `CardInventory.upgrade`       | `objectID`, material `objectID`, `priceRate`          | same                                          |
| `CardInventory.changeTheme`   | `objectID`                                            | `{"card":{...}}`                              |
| `CardInventory.sell`          | `objectID`                                            | ignored                                       |
| `CardInventory.sells`         | `"[1,2]"`                                             | ignored                                       |
| `CardInventory.lock`          | `objectID`, `isLock` (bool)                           | ignored                                       |
| `CardInventory.multiLock`     | `"[1,2]"`, `isLock` (bool)                            | ignored                                       |
| `CardBook.getList`            | target user ID                                        | see [Card book](#8-card-book)                 |
| `CardBook.regist`             | `"[1,2]"`                                             | list of theme points                          |
| `CardBook.getReward`          | achievement code, type                                | list of rewards                               |
| `CardBook.setFavoriteGroup`   | `"[1001,2001]"`                                       | ignored                                       |
| `CardBook.getFavoriteGroup`   | none                                                  | list of group codes                           |
| `Account.changeMyInfo`        | `category`, `number`, `text`                          | ignored                                       |
| `Account.getMyInfo`           | target user ID                                        | see [Profile](#13-profile-and-favourite-card) |

Lists in quotes are JSON strings, not arrays.

## 1. Rules shared by every call

### Error codes

`ApiExceptControl.Except` decides what a failed call does. There are three outcomes:

1. **Handled centrally**: -1004, -1008, -2002, -2003, -3000 to -3012, and the client's own network codes.
2. **Passed to the call**, with no popup. If the call ignores failures, the screen hangs or nothing happens.
3. **Everything else**, such as -1000: a generic popup, and the game restarts.

The complete list for outcome 2:

> -3100 to -3120, -3123 to -3127, -5000 to -5002, -5006, -5007, -5105 to -5119, -6001, -6002, -6004, -6006, -6007, -6009, -6011, -6018, -6031, -6032, -6038, -6050 to -6056, -7002, -7010, -7012, -7013, -7019, -8008, -8011, -8013, -8026, -8028, -9000 to -9002, -9004, -9005, -9007, -9008, -9014, -10001, -10002, -11001 to -11003, -12008 to -12010, -13000 to -13003, -14003, -14006 to -14008, -14015, -15001 to -15006

The codes that matter for cards:

| Code  | Name in the client           | Meaning                |
| ----- | ---------------------------- | ---------------------- |
| -6001 | `NOT_ENOUGH_DIAMOND`         |                        |
| -6004 | `NOT_ENOUGH_RHYTHM_POINT`    |                        |
| -6006 | `NOT_EXIST_PRODUCT`          |                        |
| -6007 | `NOT_AVAILABLE_PRODUCT`      |                        |
| -6018 | `NOT_ENOUGH_BUY_COUNT`       | Purchase limit reached |
| -6032 | `NOT_ENOUGH_THEME_CHANGER`   |                        |
| -7010 | `EXCEED_MAX_CARD_INVENTORY`  |                        |
| -7012 | `MISS_MATCH_INTENSIFY_PRICE` |                        |
| -7013 | `NO_MORE_THEME`              |                        |
| -7019 | `LOW_POINT_ACHIEVEMENT`      |                        |
| -9014 | `NOT_MATCH_EVENT_VALUE`      |                        |

Which code to send, per call:

| Call                    | Sensible message                                                                                        | Other codes from the list                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `buyCardPack`           | -6001, -6004: the shop switches to its "not enough" state. -6007: "The Shop is updated with new offers" | "The purchase could not be completed"                                  |
| `buyInvenExpand`        | -6006: "The card inventory cannot be expanded anymore"                                                  | "The purchase could not be completed", including -6001                 |
| `intensify`, `upgrade`  | -7012, -9014: "Event period is refreshed", then back to the title                                       | **Hangs**, including -6004. Use -1000                                  |
| `changeTheme`           | -6032, -7013                                                                                            | Nothing is shown                                                       |
| `sell`, `sells`, `lock` | none                                                                                                    | Nothing is shown                                                       |
| `multiLock`             | any: "Failed to lock/unlock Card"                                                                       |                                                                        |
| `getReward`             | none                                                                                                    | Nothing is shown                                                       |
| `getPointReward`        | -7010: inventory full                                                                                   | Nothing is shown                                                       |
| `regist`                | none                                                                                                    | A purchase that worked is reported as failed. **Never fail this call** |

The client checks balances, locks and space before it calls. A refusal therefore means either a modified client or state that has drifted, and -1000 is a good answer to both: the restart fetches the real state.

### Money

- **Paid money is spent first**, then free money. This holds for diamonds and RP (`UserControl.DecreaseDiamond`, `DecreaseRhythmPoint`).
- No reply carries a balance. The client changes its own copy, using the price in its tables, so the server must charge exactly that price.

### Retries

After a timeout the client offers to send the same call again. The body is identical, and only the random IV header is new. **There is no transaction ID.** Purchase calls wait 60 seconds.

- `sell`, `intensify` and `upgrade` cannot run twice, because their cards are gone. Refuse the second one with -1000, and the restart shows the real result.
- `buyCardPack`, `buyInvenExpand` and `changeTheme` can. **Default:** keep the last reply for each player, and send it again if the same body arrives after a connection that closed before the reply was delivered. Two purchases in a row are normal, so matching the body alone is not enough.

## 2. Grades, levels and stats

| Grade | Levels      | `cbd` row | Next grade |
| ----- | ----------- | --------- | ---------- |
| 0 C   | 1 to 5      | 0 to 4    | B          |
| 1 B   | 1 to 5      | 5 to 9    | A          |
| 2 A   | 1 to 5      | 10 to 14  | S          |
| 3 S   | 1 to 5      | 15 to 19  | R          |
| 4 R   | **1 to 50** | 20 to 69  | none       |

- The row is `grade * 5 + level - 1` for every grade.
- The R limit is `gcd` 10102. The help text says 50 too. `cbd` has rows up to R99, but they repeat R50.
- `energy` and `score` each have a range in the row: `minEnergy` to `maxEnergy` and `minScore` to `maxScore`.

**Prism cards have 10% more, rounded down**: `floor(value * 11 / 10)`. The client uses 1.1 in two places, and `cbd.prizmScore` is 10 in every row. The server sends the final numbers, and the client shows them unchanged.

**Rolling stats.** **Default:** pick energy and score separately, each uniform within the range, then apply the prism bonus. The table only gives the ranges. Whether the original rolled them together is unknown. R cards have no spread.

**Prism is a property of the card code, not of the owned card.** Each theme has one normal and one prism card per member (`cdd.type` 0 and 1). Always send `isPrism` from `cdd.type`. No upgrade turns one into the other.

## 3. Card packs

### What is on sale

`cds` has eight rows. None has a start date, an end date or a purchase limit (`buyCount` 0).

| `code` | Name                | Cards | Price        | `paymentCategory` | Text in the shop       |
| ------ | ------------------- | ----- | ------------ | ----------------- | ---------------------- |
| 0      | Premium Pack 30     | 30    | 240 diamonds | 1                 | At least one R. B to R |
| 1      | Premium Pack 10     | 10    | 90 diamonds  | 1                 | At least one S. B to R |
| 2      | Premium Pack 5      | 5     | 50 diamonds  | 1                 | At least one A. B to R |
| 3      | Card Pack 30        | 30    | 30,000 RP    | 0                 | C to S                 |
| 4      | Card Pack 10        | 10    | 10,000 RP    | 0                 | C to S                 |
| 5      | Card Pack 5         | 5     | 5,000 RP     | 0                 | C to S                 |
| 900    | Free Card Pack 1    | 1     | ad           | 0                 | Once a day             |
| 901    | Free Premium Pack 1 | 1     | ad           | 1                 | Once a day             |

- A free player can buy all of 0 to 5. The client picks the currency from `paymentCategory`: RP for normal packs, diamonds for premium and prism ones. It ignores `paymentIcon`.
- The shop texts are `lcd` 181610008 to 181610014.
- **900 and 901 are not bought.** They go through `Promotion.provideAdminReward` with 6 (normal) or 7 (premium) after an ad, and are hidden unless `Promotion.getAdminInfo` lists those types. `buyCardPack` must refuse them.

### `Store.buyCardPack`, params `[uid, token, code]`

```json
{
  "code": 1000,
  "result": [
    {
      "tag": "normalCardPack",
      "item": 0,
      "quantity": 5,
      "providableItemCode": 0,
      "context": [
        {
          "objectID": 101,
          "cardID": 1001,
          "grade": 0,
          "level": 1,
          "energy": 11,
          "score": 10,
          "isEquip": false,
          "isLock": false,
          "isPrism": false
        },
        {
          "objectID": 102,
          "cardID": 2003,
          "grade": 0,
          "level": 1,
          "energy": 12,
          "score": 12,
          "isEquip": false,
          "isLock": false,
          "isPrism": false
        },
        {
          "objectID": 103,
          "cardID": 1012,
          "grade": 0,
          "level": 1,
          "energy": 11,
          "score": 13,
          "isEquip": false,
          "isLock": false,
          "isPrism": true
        },
        {
          "objectID": 104,
          "cardID": 7002,
          "grade": 1,
          "level": 1,
          "energy": 26,
          "score": 25,
          "isEquip": false,
          "isLock": false,
          "isPrism": false
        },
        {
          "objectID": 105,
          "cardID": 5004,
          "grade": 0,
          "level": 1,
          "energy": 10,
          "score": 11,
          "isEquip": false,
          "isLock": false,
          "isPrism": false
        }
      ]
    }
  ],
  "invoke": []
}
```

- One reward holds the whole pack. `item` is the row's `paymentCategory` and `quantity` the pack size, which selects the pack picture (1, 5, 10 or 30).
- The tag is free text here. The original value is unknown.
- `[]` is the smallest valid result. The player pays and sees nothing.

What the client does on success:

1. Takes the price from its own balance.
2. Calls `CardBook.regist` if the pack has a card the book lacks, or a better grade of one it has.
3. Adds the cards to the inventory and shows them.

There is a second form with five parameters, `[uid, token, code, targetUserID, message]`, for gifts. The gift button is switched off for packs, so refuse any call that does not have exactly three.

### Which cards can appear

The shop's own "what is inside" screen (`CardPackPreviewAssist`) lists every card with **`cdd.percentage` above 0** that is not a power-up card. For all eight packs that gives the same list:

- 436 cards: 218 normal and 218 prism, in 36 themes and 24 groups.
- **No limited theme.** Those have `percentage` 0, `tmd.limitedType` 1 and a start date.
- Every listed card has weight 1.0 and no dates.
- Power-up cards (30001 to 30005) are never in a pack.

If a row ever gets a start or end date (`sellStartAt`, `sellEndAt`), apply it as well.

ARTMS (24001) and Chuu (22001) are in the list, but the fan build added them (see [asset-tables.md](asset-tables.md)).

### Grade odds

**The odds are not in any table or in the client.** The game showed them on a web page, opened from the "Drop Rate" button (`ProbabilityUrl` in the manifest). We do not have that page.

What the shop texts do publish:

| Source                                     | Published                                                                |
| ------------------------------------------ | ------------------------------------------------------------------------ |
| Starter packs (`lcd` 63214001 to 63214003) | 75% / 20% / 5% for the lowest, middle and highest of three grades        |
| Premium packs                              | One guaranteed card, by size: R, S or A                                  |
| Special offers                             | "2x", "3x", "5x" or "10x" chance for prism, compared to the default pack |
| Special offers                             | "Prism Cards have a 33% chance", "50% chance"                            |

`gcd` 2001 is `[0.6,0.3,0.1]` and the client never reads it. Its purpose is unknown, so do not treat it as pack odds.

**Default odds:**

|              | C   | B   | A    | S    | R    |
| ------------ | --- | --- | ---- | ---- | ---- |
| Normal pack  | 75% | 20% | 4.5% | 0.5% | 0    |
| Premium pack | 0   | 75% | 20%  | 4.5% | 0.5% |

- Reasoning: the official 75 / 20 / 5 split, with the last 5% shared between the two best grades.
- These packs cannot be sold back at a profit: a card costs 1,000 RP, and sells for 333 RP on average.

**Default guarantee:** roll every card first. If none reaches the promised grade, raise one card to exactly that grade. With the odds above, a Premium Pack 30 holds 1.01 R cards on average.

**Default prism chance: 5% for each card, in both packs.** Reasoning: the largest multiplier offered is 10x, and the highest chance advertised for a mixed pack is 50%. Equal weights in `cdd` would give 50%, which contradicts the "5x" offers.

**Default card choice:** grade, then prism or normal, then one card of that type from the eligible list by `percentage`. New cards are level 1, unlocked and not equipped.

If the odds are published to players, `ProbabilityUrl` can point to a page of ours.

### Points and pity

- No pity counter exists in the client or the tables.
- **Point rewards** (`pre`) were a separate system: buying certain limited theme products earned points, and 200 or 250 of them paid for one R card of the player's choice (one row gave a random box for 60). All 63 rows ended by 28 March 2024.
- `Store.getStoreCardPackPoint` runs at login with `true`, and with `false` in the shop. Answer `[]`. An active row would look like this:

```json
{
  "code": 1000,
  "result": [
    {
      "pointDataCode": 60,
      "point": 120,
      "isAvailable": false,
      "grade": 4,
      "themeList": ["2007"],
      "category": 62
    }
  ],
  "invoke": []
}
```

- When `isAvailable` is true, the client opens the choice and calls `getPointReward`, with null instead of a card if there is nothing to choose. While no row is active, refuse `getPointReward`.
- How many points each product gave is not in any table.
- `Store.selectItem` spends a selection ticket. The last parameter is a card code for card tickets (16), and a group code for artist and group tickets (32, 33). The tickets are sold in the shop, so the rules belong with it.

## 4. Upgrading

### Which call

The client decides by the level of the target:

| Target                  | Call                              | Effect               | Chance     |
| ----------------------- | --------------------------------- | -------------------- | ---------- |
| Below its maximum level | `intensify` with 1 to 5 materials | +1 level per success | from `cid` |
| C, B, A or S at level 5 | `upgrade` with 1 material         | next grade, level 1  | 100%       |
| R at level 50           | none                              |                      |            |

The maximum of 5 materials is `gcd` 11001.

### Materials

| Rule                            | `intensify`        | `upgrade` |
| ------------------------------- | ------------------ | --------- |
| Not the target itself           | yes                | yes       |
| Not equipped, not locked        | yes                | yes       |
| Not the player's favourite card | yes                | yes       |
| Same member (`artistID`)        | no, any card works | **yes**   |
| Same grade and level            | no                 | **yes**   |
| Power-up cards allowed          | yes                | no        |

- `artistID` is unique to one member of one group, so "same member" also means the same group. The theme can differ, and so can prism.
- The favourite card is set with `Account.changeMyInfo` category 2, see [Profile](#13-profile-and-favourite-card). It is not the leader card of the last song.
- The target itself can be equipped, locked or the favourite.

### Chance and price

`cid` is a grid. The **row is the target** and the **column is the material**, both as the `cbd` row number. Each cell has a chance in percent (`C1`) and a price in RP (`C1Price`).

| Target | Material C1 | B1    | A1    | S1    | R1    | Price with C1 | with S1 |
| ------ | ----------- | ----- | ----- | ----- | ----- | ------------- | ------- |
| C1     | 100         | 100   | 100   | 100   | 100   | 93            | 154     |
| C4     | 83.74       | 92.74 | 100   | 100   | 100   | 93            | 154     |
| B4     | 63.86       | 72.86 | 81.86 | 90.86 | 98.24 | 283           | 449     |
| A4     | 43.88       | 52.88 | 61.88 | 70.88 | 78.26 | 589           | 926     |
| S4     | 23.70       | 32.70 | 41.70 | 50.70 | 58.08 | 1,510         | 2,362   |
| R1     | 15.48       | 24.48 | 33.48 | 42.48 | 49.86 | 2,400         | 3,748   |
| R49    | 1.00        | 3.40  | 12.40 | 21.40 | 28.78 | 15,702        | 24,473  |

- Load the file rather than copying numbers. Rows for C5, B5, A5 and S5 have chance -1, and anything past R50 has -2: both mean "not allowed".
- The R50 row has normal chances, but the client never offers it. Refuse it by level, not by the table.
- The `upgrade` price is in the row of the target: **2,500** (C5), **5,000** (B5), **10,000** (A5) and **20,000** (S5).
- **Power-up cards** use `cdd.intensifyPercentage` (100, 70, 50, 30 or 10) as the chance and **cost 0 RP**. The client's price for them is a constant that is never set, and the shop text promises "without any resource usage".

**Each material is one separate attempt**, in the order sent. The client adds the chances up on screen, but shows one result per material.

**Default:** use the row of the target's level at the start for every attempt in the call. That matches the odds the player saw, and the client already charges this way.

### `probabilityRate` and `priceRate`

These come from an event that the server announces with `Promotion.getGMEventInfo` (type 1 is chance, type 2 is price). Without one, both are `1.0`.

|                   | Value                 | Effect                                                                            |
| ----------------- | --------------------- | --------------------------------------------------------------------------------- |
| `probabilityRate` | 1                     | none                                                                              |
|                   | above 1, such as 200  | `1 - (1 - p) ^ (rate / 100)`, so 200 is like trying twice. Not for power-up cards |
| `priceRate`       | 1                     | none                                                                              |
|                   | any other, such as 50 | `trunc(price - price * rate / 100)`, so 50 is half price                          |

**The server must not use the values it receives.** Compute from its own event settings, and answer -9014 if they differ. The client then shows "Event period is refreshed" and restarts, which fetches the current event.

While no event runs, expect exactly 1 and 1. The number may arrive as `1` or `1.0`.

### `CardInventory.intensify`, params `[uid, token, objectID, "[2,3]", probabilityRate, priceRate]`

```json
{
  "code": 1000,
  "result": {
    "intensifyResult": [0, 1],
    "card": {
      "objectID": 101,
      "cardID": 1001,
      "grade": 0,
      "level": 2,
      "energy": 14,
      "score": 13,
      "isEquip": true,
      "isLock": false,
      "isPrism": false
    },
    "provide": null
  },
  "invoke": []
}
```

| Key               | Notes                                                                              |
| ----------------- | ---------------------------------------------------------------------------------- |
| `intensifyResult` | One entry per material used: 0 success, 1 failed. 2 means "aborted"                |
| `card`            | The target after all attempts. **Required**, with the same `objectID` and `cardID` |
| `provide`         | Never read. Keep null                                                              |

What the client does on success, for each entry of `intensifyResult`:

- Removes the material at that position, **whatever the result**.
- Takes that material's price.

So failed attempts cost the material and the RP, and the number of entries decides how much is consumed. An aborted entry is charged too, but not shown.

**Default:** stop when the target reaches its maximum level, and send a shorter list. The leftover materials then stay with the player, and cost nothing. How the original used "aborted" is unknown.

### `CardInventory.upgrade`, params `[uid, token, objectID, materialObjectID, priceRate]`

```json
{
  "code": 1000,
  "result": {
    "intensifyResult": [0],
    "card": {
      "objectID": 101,
      "cardID": 1001,
      "grade": 1,
      "level": 1,
      "energy": 25,
      "score": 27,
      "isEquip": true,
      "isLock": false,
      "isPrism": false
    },
    "provide": null
  },
  "invoke": []
}
```

- The screen always promises 100%, so never return a failure. An empty `intensifyResult` would leave the material and the RP on the client.
- The first card stays and the second is consumed.
- That the new grade starts at level 1 is **unconfirmed**. The client accepts any level, but every price and chance table fits it.
- A new grade is followed by `CardBook.regist` for that card.

**Stats:** level and grade ranges never overlap, so a new roll is always higher. **Default:** roll once for the final level, and leave the stats alone if every attempt failed.

## 5. Theme change

### `CardInventory.changeTheme`, params `[uid, token, objectID]`

Turns a card into another random theme of the same member, for one theme changer.

```json
{
  "code": 1000,
  "result": {
    "card": {
      "objectID": 101,
      "cardID": 1111,
      "grade": 3,
      "level": 4,
      "energy": 90,
      "score": 88,
      "isEquip": true,
      "isLock": false,
      "isPrism": false
    }
  },
  "invoke": []
}
```

- The client takes 1 from `themeChanger`, removes the old card and adds the new one. The same `objectID` works, and keeps the deck and the favourite intact.
- **Candidates:** cards of the same `artistID` in a theme with `tmd.themePercentage` of 1 or more, except the current theme. All 39 normal themes have 20, and limited themes have 0.
- A limited theme card can be changed, and becomes a normal theme for good. The client warns about it first.
- Grade and level stay: the item text says "the level of your current card will be kept, only the theme being changed".
- **Default:** weight the themes by `themePercentage`, keep prism cards prism, and keep the stats.
- Refuse locked cards, power-up cards and players without a theme changer (-6032). Answer -7013 if there is no candidate, which is the case for members with a single normal theme.
- Three themes in `tmd` (22002, 22003 and 23003) have no cards, so build the candidates from `cdd`.

## 6. Selling and locking

### Price

`csd` has one price per grade. **Level, stats, theme and prism do not matter.**

| C   | B   | A     | S     | R     |
| --- | --- | ----- | ----- | ----- |
| 200 | 600 | 1,200 | 1,800 | 2,400 |

The money goes to `freeRhythmPoint`.

### `CardInventory.sell`, params `[uid, token, objectID]`

### `CardInventory.sells`, params `[uid, token, "[1,2,3]"]`

```json
{ "code": 1000, "result": null, "invoke": [] }
```

The client removes the cards and adds the total by itself.

| Restriction    | `sell`           | `sells`   |
| -------------- | ---------------- | --------- |
| Locked         | refused          | skipped   |
| Equipped       | no button        | skipped   |
| Favourite card | refused          | skipped   |
| Power-up card  | cannot be opened | skipped   |
| Cards per call | 1                | up to 100 |

The bundle filters (highest grade, highest level, prism, limited themes) are applied on the client only. The server just receives the list, so it must check every card and refuse the whole call if one is not allowed. Selling part of the list would leave the client with the wrong balance.

Selling does not remove anything from the card book.

### `CardInventory.lock`, params `[uid, token, objectID, isLock]`

### `CardInventory.multiLock`, params `[uid, token, "[1,2,3]", isLock]`

```json
{ "code": 1000, "result": null, "invoke": [] }
```

The client sets `isLock` on the listed cards. `multiLock` is used from the theme screen. Both calls set a state, so repeating them is harmless.

## 7. Inventory space

### Limits

- The base is **200 cards** (`gcd` 4). Every owned card counts, including equipped and power-up cards.
- `maxCardInvenCount` in the login reply is the limit, and `cardInvenExpandCount` is the number of bought slots.
- Slots can also be a reward (`item` 3). The client then raises only the limit, so store the two numbers separately.

### `Store.buyInvenExpand`, params `[uid, token]`

```json
{ "code": 1000, "result": null, "invoke": [] }
```

The price comes from the `ces` row whose `currentExpandCount` equals the player's `cardInvenExpandCount`. Each purchase adds 20 to both numbers, and takes the diamonds.

| Slots already bought | Price |
| -------------------- | ----- |
| 0 to 60              | 5     |
| 80 to 140            | 10    |
| 160 to 220           | 20    |
| 240 to 300           | 30    |
| 320 to 380           | 40    |
| 400 to 1,680         | 50    |

After 1,700 bought slots there is no row: answer -6006. That is 1,900 cards in total, and 3,670 diamonds. The shop shows a higher maximum of 2,700, from `gcd` 5, which cannot be reached.

### When it is full

- **Purchases:** the client refuses before calling if `cards + quantity + bonusQuantity` is above the limit. The server must do the same with -7010.
- **Rewards:** they cannot be refused, so the cards go to the message box. Leave them out of the reply and push two messages:

```json
{
  "code": 1000,
  "result": [],
  "invoke": [
    { "method": "exceedMaxCardInventory", "params": [] },
    { "method": "sendCardPackInPostBox", "params": [] }
  ]
}
```

`exceedMaxCardInventory` shows "The new cards are moved to your message inbox" when the reward popups close. `sendCardPackInPostBox` marks the message box as new. Whether the first also shows with an empty reward list is **unconfirmed**.

The entry in `PostBox.getMessageList`, whose `result` is a bare array:

```json
{
  "objectID": 1,
  "provideItem": 1,
  "quantity": 10,
  "sender": "SUPERSTAR",
  "type": 0,
  "subject": "Locale@1",
  "description": "Locale@1",
  "status": 0,
  "expiredAt": 1769126400000,
  "provideItemSub": null,
  "isLimited": false
}
```

- `Locale@1` is text 1 of `lcd`: "This card has been moved to message box, because there's no slot left". The client treats that exact subject as an overflow message.
- `type` is 0 card, 1 notice, 2 event and 3 gift. `status` is 0 for unread.
- `PostBox.takeAttachment` `[uid, token, messageID, isLimited]` returns rewards. Answer -7010 if there is still no space, which shows the right popup.
- **Default:** roll the cards when they are earned and store them with the message, so that waiting cannot change the result. Keep them for 30 days, the time the shop texts give for point rewards.

## 8. Card book

The book remembers the best grade ever owned of each card code. Normal and prism cards are separate entries.

### `CardBook.getList`, params `[uid, token, targetUserID]`

Called at login for the player, and later for other players.

```json
{
  "code": 1000,
  "result": {
    "card": [{ "cardID": 1001, "grade": 0, "createdAt": 1766534400000 }],
    "themePointList": [{ "groupID": 1001, "themeID": 1001, "themePoint": 0 }],
    "cardRewardCode": 0,
    "themeRewardCode": 1000,
    "totalBuff": 0
  },
  "invoke": []
}
```

| Key               | Meaning                                                                     |
| ----------------- | --------------------------------------------------------------------------- |
| `card`            | One entry per card code, with the best grade                                |
| `themePointList`  | Points of each theme. The client does not calculate them                    |
| `cardRewardCode`  | Code of the **next** card achievement to claim. Starts at 0                 |
| `themeRewardCode` | Code of the next theme achievement. **Starts at 1000**, not 0               |
| `totalBuff`       | Shown as "Total Buff Score Obtained". No row of `cac` grants any, so send 0 |

A code that is not in `cac` for that type means "everything claimed", so send 100 and 1100 after the last ones. Sending 0 for `themeRewardCode` therefore hides all theme rewards.

### `CardBook.regist`, params `[uid, token, "[101,102]"]`

The client sends the `objectID`s of cards that are new to its book or have a better grade. It does so after a pack, an upgrade, a theme change and any reward, and at login for cards the book lacks.

```json
{ "code": 1000, "result": [{ "groupID": 1001, "themeID": 1001, "themePoint": 3 }], "invoke": [] }
```

- `themePoint` **replaces** the old value. Send the new total of each theme involved.
- `[]` is the smallest valid result.
- **Default:** update the book on the server whenever a card is granted or changes grade. This call then only returns the current points, and a client that skips or repeats it changes nothing.

### Points

|              | Rule                                                                              |
| ------------ | --------------------------------------------------------------------------------- |
| Card points  | 1 per entry in the book (`cap` code 0). The client counts them itself             |
| Theme points | For each complete theme, by grade: C 3, B 5, A 7, S 10, R 15 (`cap` codes 1 to 5) |

- The client sums those five to get the most a theme can give, which is **40**. So the grades add up: a theme complete in B gives 3 + 5 = 8, and one complete in R gives 40.
- The text reads "Add points by matching your Themes in C~R Grades".
- **Default:** a theme is complete in a grade when every member has a card of that theme with at least that grade, and a normal or a prism card both count. One set of 40 per theme fits the client's total, but which cards count is **unconfirmed**.
- Themes without cards, and the power-up cards, never count.

### `CardBook.getReward`, params `[uid, token, code, type]`

`type` is 0 for cards and 1 for themes. `cac` has 100 levels of each:

| Type     | Codes        | Points needed            | Reward             |
| -------- | ------------ | ------------------------ | ------------------ |
| 0 cards  | 0 to 99      | 20, 40, ... 2,000        | 10 to 109 diamonds |
| 1 themes | 1000 to 1099 | 40, 120, 240, ... 11,880 | 2,000 to 40,000 RP |

```json
{
  "code": 1000,
  "result": [
    { "tag": "cardBook", "item": 9, "quantity": 10, "context": [], "providableItemCode": 0 }
  ],
  "invoke": []
}
```

- Type 0 pays free diamonds (`item` 9) and type 1 free RP (`item` 10). `cac.rewardItem` uses its own numbers for these, 2 and 4, so do not send it as `item`.
- The client claims one level at a time and moves to the next code by itself.
- Accept only the player's next code. Answer -7019 if the points are too low.

### Favourite groups

`setFavoriteGroup` stores up to 5 group codes, and `getFavoriteGroup` returns them as a bare array, such as `[1001,2001]`.

## 9. The reward object

Every call that gives something returns a list of these.

| Key                  | Type   | Meaning                                                 |
| -------------------- | ------ | ------------------------------------------------------- |
| `tag`                | string | Some screens only show certain tags. The shop shows all |
| `item`               | int    | What it is, from `PaymentCategory` below                |
| `quantity`           | int    | The amount. For packs, the pack size                    |
| `context`            | array  | Details, by category. **Must be an array**              |
| `providableItemCode` | int    | Only read for `item` 95. Send 0 otherwise               |

| `item`                                      | Reward                         | `context`                                                               | Client credits it                 |
| ------------------------------------------- | ------------------------------ | ----------------------------------------------------------------------- | --------------------------------- |
| 4, 9                                        | Diamonds, paid and free        | `[]`                                                                    | when the popup closes             |
| 5, 10                                       | RP, paid and free              | `[]`                                                                    | when the popup closes             |
| 6, 11                                       | Headphones, paid and free      | `[]`                                                                    | when the popup closes             |
| 12, 13                                      | Dalcom coins, paid and free    | `[]`                                                                    | when the popup closes             |
| 7                                           | Nickname change                | `[]`                                                                    | when the popup closes             |
| 14                                          | Theme changer                  | `[]`                                                                    | when the popup closes             |
| 3                                           | Inventory slots                | `[]`                                                                    | when the popup closes, limit only |
| 0, 92 to 94                                 | Normal pack                    | cards                                                                   | at once                           |
| 1, 29 to 31, 69 to 80, 85 to 88, 101 to 104 | Premium pack                   | cards                                                                   | at once                           |
| 64 to 67, 97 to 100                         | Prism pack                     | cards                                                                   | at once                           |
| 18 to 21, 39 to 50                          | Year pack                      | cards                                                                   | at once                           |
| 2, 8, 17, 54, 55, 63, 68, 81, 82, 84        | Single or special cards        | cards                                                                   | at once                           |
| 15                                          | Power-up cards                 | cards                                                                   | at once                           |
| 89, 90                                      | Free pack from an ad           | cards                                                                   | at once                           |
| 16, 32, 33                                  | Card, artist and group tickets | `{"category":16,"code":0,"count":1}`                                    | at once                           |
| 25                                          | Jump-up ticket                 | same                                                                    | at once                           |
| 27                                          | Profile picture                | `{"objectID":1,"owner":1,"profileCode":1001,"createdAt":1766534400000}` | at once                           |
| 56                                          | Lobby background               | `{"bgCode":1}`                                                          | at once                           |
| 57                                          | Live theme card                | `{"code":1,"objectID":1}`                                               | at once                           |
| 58, 59                                      | Video, sound                   | `{"code":1}`                                                            | at once                           |
| 60                                          | Star pass points               | not traced                                                              |                                   |
| 62                                          | Choice of a limited card       | `{"grade":4,"themeList":["2007"],"isLimited":false}`                    | opens the choice                  |
| 83, 91                                      | Artist pack, and package       | `{"owner":1,"artistPackCode":1,"createdAt":1766534400000}`              | at once                           |
| 95                                          | Event card choice              | uses `providableItemCode`                                               | opens the choice                  |
| 26, 28                                      | Membership, random box         |                                                                         | **ignored**                       |

- Several entries of the same currency add up and show as one total.
- **Cards** are the full object from [song-loop.md](song-loop.md), as in the pack example. An unknown `cardID` throws. An empty `context` shows nothing, even with a `quantity`.
- **Power-up cards** are owned cards with codes 30001 (100%), 30002 (70%), 30003 (50%), 30004 (30%) and 30005 (10%). **Default:** grade 0, level 1, energy 0 and score 0, because the originals are unknown.
- **Duplicates:** if the player already owns a profile or background, the original gave diamonds instead. Send them with the tag `duplicateItemReward` and `item` 9, and push `duplidateProfile` or `duplidateBg` with the codes as parameters.

## 10. What a production server must enforce

The client is never trusted with a price, a chance or a result.

**Ownership and input**

1. The token belongs to `uid`. Every `objectID` exists and belongs to that player.
2. ID lists parse as arrays of whole numbers, are not empty, have no duplicates, and stay within the limit: 5 for `intensify`, 100 for `sells`. `multiLock` needs a limit of our own, and the inventory limit is a natural one.
3. The number and type of parameters are exact.

**Money**

4. Prices come from the server's copy of `cds`, `cid`, `csd` and `ces`. It must be the same version the client downloaded.
5. The balance covers the full price before anything changes, and no balance can go below zero.
6. Paid money is spent before free money.

**Atomic changes**

7. Balance, cards, book and message box change in one transaction, or not at all.
8. Requests of one player run one at a time. Two at once must not spend the same RP, use the same material twice, or pass the space check together.
9. An `objectID` is never reused, even after the card is gone.

**Random results**

10. All rolls happen on the server, with a secure random generator, and are stored before the reply is sent.
11. Log every roll with its odds. This is the only way to answer complaints and to tune the defaults.

**Cards**

12. Packs: the row exists and is on sale, 900 and 901 are refused, and the whole pack fits.
13. Materials and sold cards are not equipped, locked or the favourite. The target is not its own material.
14. `intensify`: the target is below its maximum level, and is not a power-up card.
15. `upgrade`: C to S at level 5. The material has the same `artistID`, grade and level.
16. `probabilityRate` and `priceRate` match the server's own event.
17. Stats lie within the `cbd` range for the grade and level, with the prism bonus. This makes a good database check.
18. At most one equipped card for each `artistID`, also after an upgrade or theme change.

**Card book**

19. Entries come from cards that were really granted. `regist` only accepts cards the player owns.
20. Each achievement pays once, in order, and only with enough points counted by the server.

## 11. Decisions to make

The original values are unknown. Each has a default above.

| Question                                                                                              | Default                           |
| ----------------------------------------------------------------------------------------------------- | --------------------------------- |
| Grade odds of normal packs                                                                            | 75 / 20 / 4.5 / 0.5               |
| Grade odds of premium packs                                                                           | 75 / 20 / 4.5 / 0.5               |
| How the guarantee works                                                                               | Raise one card if none reaches it |
| Prism chance                                                                                          | 5% per card                       |
| Do the fan-made ARTMS and Chuu cards appear in packs?                                                 | Yes, as the table says            |
| Does anything bring limited themes back? They are 1,068 of the 1,504 cards, and no open pack has them | The admin panel schedules them    |
| Are energy and score rolled separately?                                                               | Yes, uniform                      |
| Chance for later attempts in one `intensify` call                                                     | From the starting level           |
| Materials left over at the maximum level                                                              | Kept                              |
| Weights, prism and stats in a theme change                                                            | By `themePercentage`, kept, kept  |
| Which cards complete a theme                                                                          | Normal or prism, one per member   |
| How long cards wait in the message box                                                                | 30 days                           |
| Repeated purchase after a timeout                                                                     | Send the stored reply again       |

## 12. Corrections to other documents

- [song-loop.md](song-loop.md) gives R cards levels 1 to 99. The limit is 50.
- [boot-flow.md](boot-flow.md) sends `themeRewardCode: 0` as the smallest result. It works, but hides all theme rewards. Use 1000.

## 13. Profile and favourite card

The favourite card is part of the profile. The client calls it "Favorite Card" on screen and `LeaderCard` or `repCardInfo` in code. It is **separate from `leaderCard`** in the login reply, which follows the last song.

### `Account.changeMyInfo`, params `[uid, token, category, number, text]`

`category` is an int, `number` a long and `text` a string or null.

| `category` | Name in the client     | `number`                                | `text`                                  |
| ---------- | ---------------------- | --------------------------------------- | --------------------------------------- |
| 0          | `InfoPopupTopColor`    | -2                                      | colour as `rrggbb`, lower case, or `""` |
| 1          | `InfoPopupBottomColor` | -2                                      | same                                    |
| 2          | `LeaderCard`           | `objectID` of the card, **-1 to clear** | null                                    |
| 3          | `LeaderTheme`          | theme code, -1 to clear                 | null                                    |
| 4          | `LeaderBackground`     | background code, -1 to clear            | null                                    |
| 5          | `StatusMsg`            | -2                                      | 1 to 40 characters                      |

- -2 only means "not used".
- Confirming the colour popup sends category 0 and then 1, even if only one changed. A colour that was never chosen is sent as `""`, so accept that.

```json
{ "code": 1000, "result": null, "invoke": [] }
```

`result` is never read. The code must be exactly 1000. The client then changes its own copy: for a card it takes the code, grade and level from its inventory.

| Category | -5116                                                | Other codes from the list in section 1            |
| -------- | ---------------------------------------------------- | ------------------------------------------------- |
| 0, 1, 2  | as other codes                                       | error popup, then the game restarts               |
| 3, 4     | as other codes                                       | nothing is shown, and the setting stays as it was |
| 5        | "Please try again after removing any filtered words" | error popup, then the game restarts               |

None of them hang. The client also defines -5112 (wrong type), -5113 (wrong value), -5114 (same value) and -5115 (not owned), but treats them like any other. They fit well for refusing a request.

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
- At login, any code except 1000 makes the login fail. For another player, a code from the list, such as -5002, leaves the popup without these details.

### When the favourite card is gone

- **Own profile:** the client looks the `objectID` up in its inventory. If it is not there, the slot is empty. There is no error, and it does not tell the server.
- **Other players:** they see whatever card the server describes, so a stale entry keeps showing a card that no longer exists.
- The client does not let the favourite be sold or used as a material, so this only happens through a modified client or a server mistake.

**What the server should do:**

1. Store only the `objectID`, and clear it when that card is deleted. Send `"repCardInfo":null` for no favourite.
2. Build `cardID`, `cardGrade` and `cardLevel` from the card on every read. They change with upgrades and theme changes, and the client does not send the choice again.
3. Accept category 2 only for -1 or a card the player owns that is not a power-up card.
4. Keep refusing to sell or consume the favourite, as listed in section 10.

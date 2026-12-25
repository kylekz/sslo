# Cards: packs, upgrading, selling and the card book

Everything that creates, changes or removes a card: how the client handles it, and what our server does.

The client's part was read from `libil2cpp.so` and the tables. **Seen live** means the running game confirmed it, and **unconfirmed** marks a guess. File names are below `apps/server/src`.

The general response rules are in [boot-flow.md](boot-flow.md), and decks are in [song-loop.md](song-loop.md). The favourite card, `Account.getMyInfo` and `Account.changeMyInfo` are part of the [profile](shop.md#7-profile). `uid` and `token` are the first two parameters of every call. Tables are named by their short file name, such as `cid` for `cid.json`.

## Calls at a glance

Some wire names, and the order of some parameters, differ from the C# names. The handlers are in `cards/CardCalls.ts`.

| Wire name                     | Params after `uid, token`                             | `result`                                             |
| ----------------------------- | ----------------------------------------------------- | ---------------------------------------------------- |
| `Store.buyCardPack`           | `code`                                                | list of rewards                                      |
| `Store.buyRecommendItem`      | `code`, stock the client last saw                     | list of rewards, see [Limited packs](#limited-packs) |
| `Store.buyInvenExpand`        | none                                                  | ignored                                              |
| `Store.getStoreCardPackPoint` | `loginState` (bool)                                   | list, always `[]`                                    |
| `Store.getPointReward`        | `code`, `cardCode` or null                            | Not built, see [Points](#points-and-pity)            |
| `CardInventory.intensify`     | `objectID`, `"[2,3]"`, `probabilityRate`, `priceRate` | see [Upgrading](#4-upgrading)                        |
| `CardInventory.upgrade`       | `objectID`, material `objectID`, `priceRate`          | same                                                 |
| `CardInventory.changeTheme`   | `objectID`                                            | `{"card":{...}}`                                     |
| `CardInventory.sell`          | `objectID`                                            | ignored                                              |
| `CardInventory.sells`         | `"[1,2]"`                                             | ignored                                              |
| `CardInventory.lock`          | `objectID`, `isLock` (bool)                           | ignored                                              |
| `CardInventory.multiLock`     | `"[1,2]"`, `isLock` (bool)                            | ignored                                              |
| `CardBook.getList`            | target user ID                                        | see [Card book](#8-card-book)                        |
| `CardBook.regist`             | `"[1,2]"`                                             | list of theme points                                 |
| `CardBook.getReward`          | achievement code, type                                | list of rewards                                      |
| `CardBook.setFavoriteGroup`   | `"[1001,2001]"`                                       | ignored                                              |
| `CardBook.getFavoriteGroup`   | none                                                  | list of group codes                                  |

Lists in quotes are JSON strings, not arrays. Where the result is ignored, the reply is `{"code":1000,"result":null,"invoke":[]}`.

## 1. Rules shared by every call

### Error codes

`ApiExceptControl.Except` decides what a failed call does. There are three outcomes:

1. **Handled centrally**: -1004, -1008, -2002, -2003, -3000, -3009, -3011, -3012, and the client's own network codes.
2. **Passed to the call**, with no popup. If the call ignores failures, the screen hangs or nothing happens.
3. **Everything else**, such as -1000: a generic popup, and the game restarts.

The complete list for outcome 2, the "pass-through" or "listed" codes:

> -3001, -3002, -3006, -3008, -3100 to -3120, -3123 to -3127, -5000 to -5002, -5006, -5007, -5105 to -5119, -6001, -6002, -6004, -6006, -6007, -6009, -6011, -6018, -6031, -6032, -6038, -6050 to -6056, -7002, -7010, -7012, -7013, -7019, -8008, -8011, -8013, -8026, -8028, -9000 to -9002, -9004, -9005, -9007, -9008, -9014, -10001, -10002, -11001 to -11003, -12008 to -12010, -13000 to -13003, -14003, -14006 to -14008, -14015, -15001 to -15006

`game/GameError.ts` names the ones we send. For cards:

| Code  | Name in the client           | We send it for                                                   |
| ----- | ---------------------------- | ---------------------------------------------------------------- |
| -6001 | `NOT_ENOUGH_DIAMOND`         | Packs and inventory slots                                        |
| -6004 | `NOT_ENOUGH_RHYTHM_POINT`    | Packs. Upgrades get -1000 instead                                |
| -6006 | `NOT_EXIST_PRODUCT`          | No more inventory slots to buy                                   |
| -6007 | `NOT_AVAILABLE_PRODUCT`      | A pack that is not on sale, or has another price since the login |
| -6018 | `NOT_ENOUGH_BUY_COUNT`       | A limited pack over its daily limit                              |
| -6032 | `NOT_ENOUGH_THEME_CHANGER`   | A theme change without a theme changer                           |
| -7010 | `EXCEED_MAX_CARD_INVENTORY`  | A pack that does not fit                                         |
| -7012 | `MISS_MATCH_INTENSIFY_PRICE` | Never                                                            |
| -7013 | `NO_MORE_THEME`              | A theme change with nothing to change to                         |
| -7019 | `LOW_POINT_ACHIEVEMENT`      | An achievement with too few points                               |
| -9014 | `NOT_MATCH_EVENT_VALUE`      | Upgrades with the odds or prices of an event                     |

What the client shows, per call:

| Call                   | Codes with a message of their own                                                                       | Other codes from the list                              |
| ---------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `buyCardPack`          | -6001, -6004: the shop switches to its "not enough" state. -6007: "The Shop is updated with new offers" | "The purchase could not be completed"                  |
| `buyInvenExpand`       | -6006: "The card inventory cannot be expanded anymore"                                                  | "The purchase could not be completed", including -6001 |
| `intensify`, `upgrade` | -7012, -9014: "Event period is refreshed", then back to the title                                       | **Hangs**, including -6004                             |
| `changeTheme`          | -6032, -7013                                                                                            | Nothing is shown                                       |
| `sell`, `sells`        | none                                                                                                    | Nothing is shown                                       |
| `lock`                 | On the equip screen, any: "Failed to lock/unlock Card"                                                  | Elsewhere nothing is shown                             |
| `multiLock`            | any: "Failed to lock/unlock Card"                                                                       |                                                        |
| `getReward`            | none                                                                                                    | Nothing is shown                                       |
| `getPointReward`       | -7010: inventory full                                                                                   | Nothing is shown                                       |
| `regist`               | none                                                                                                    | A purchase that worked is reported as failed           |

**For everything else the server sends -1000.** The client checks balances, locks and space before it calls. A refusal therefore means either a modified client or state that has drifted, and the restart fetches the real state.

### Prices and repeats

- No reply carries a balance. The client changes its own copy, using the price in its tables, so the server charges exactly that price. [shop.md](shop.md#1-currencies) has the rules for currencies.
- After a timeout the client offers to send the same call again. The body is identical, and only the random IV header is new. **There is no transaction ID.** Purchase calls wait 60 seconds.
- The server does not remember replies, so a repeated purchase buys a second time. [shop.md](shop.md#8-which-calls-can-safely-run-twice) lists what happens for each call.

### What the server checks

Beyond the [rules for all calls](server.md#rules-to-keep):

- Every `objectID` belongs to the player. Lists are not empty, have no duplicates, and have at most 5 cards for `intensify`, 100 for `sells` and 3,000 for `multiLock`.
- **If one card of a list is not allowed, the whole call fails.** Doing a part would leave the client with a wrong balance.
- Materials and sold cards are not equipped, locked or the favourite (`Cards.findSpendable`).
- At most one card is equipped for each member of a group (`Cards.equip`).
- An `objectID` is never used again, even after the card is gone.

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
- `energy` and `score` each have a range in the row: `minEnergy` to `maxEnergy` and `minScore` to `maxScore`. R cards have no spread.
- **Prism cards have 10% more, rounded down**: `floor(value * 11 / 10)`. The client uses 1.1 in two places, and `cbd.prizmScore` is 10 in every row. The server sends the final numbers, and the client shows them unchanged.
- **Prism is a property of the card code, not of the owned card.** Each theme has one normal and one prism card per member (`cdd.type` 0 and 1). No upgrade turns one into the other.

The server rolls energy and score separately, each uniform within its range, then adds the prism bonus (`cards/Cards.ts`, `rollStats`). Whether the original rolled them together is unknown.

## 3. Card packs

### What is on sale

`cds` has eight rows. None has a start date, an end date or a purchase limit (`buyCount` 0). The admin panel can change prices and take packs off sale.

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

- The client picks the currency from `paymentCategory`: RP for normal packs, diamonds for premium and prism ones. It ignores `paymentIcon`.
- The shop texts are `lcd` 181610008 to 181610014.
- **900 and 901 are not bought.** They go through `Promotion.provideAdminReward` with 6 (normal) or 7 (premium) after an ad, and are hidden unless `Promotion.getAdminInfo` switches those places on. Our ads are off, and `buyCardPack` refuses both with -6007.

### `Store.buyCardPack`, params `[uid, token, code]`

```json
{
  "code": 1000,
  "result": [
    {
      "tag": "cardPack",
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
        }
      ]
    }
  ],
  "invoke": []
}
```

- One reward holds the whole pack. `context` has every card, and is shortened here. `item` is the row's `paymentCategory` and `quantity` the pack size, which selects the pack picture (1, 5, 10 or 30).
- The tag is free text here. The original value is unknown.
- `[]` is the smallest valid result. The player pays and sees nothing.
- New cards are level 1, unlocked and not equipped.

What the client does on success:

1. Takes the price from its own balance.
2. Calls `CardBook.regist` if the pack has a card the book lacks, or a better grade of one it has.
3. Adds the cards to the inventory and shows them.

The longer form for [gifts](shop.md#rules-shared-by-all-of-them) cannot be reached, and the server refuses it.

### Which cards can appear

The shop's own "what is inside" screen (`CardPackPreviewAssist`) lists every card with **`cdd.percentage` above 0** that is not a power-up card. For all eight packs that gives the same list:

- In the original tables, 436 cards: 218 normal and 218 prism, in 36 themes and 24 groups. ARTMS (24001) and Chuu (22001) are among them, although the fan build added them (see [asset-tables.md](asset-tables.md)). Regular themes from the admin panel join them.
- Every listed card has weight 1.0 and no dates.
- **No limited theme.** Those have `percentage` 0, `tmd.limitedType` 1 and a start date. They are 1,068 of the 1,504 original cards, and only come from [limited packs](#limited-packs).
- Power-up cards (30001 to 30005) are never in a pack.
- Packs from events and gifts can also be about limited themes, one theme, one album or one artist, see [Prizes](#prizes).

The server draws from the same list, but only from cards that were published when the player logged in, because the game stops at a card it does not know (`LiveContent.knownCards`).

### Odds

**The original odds are not in any table or in the client.** The game showed them on a web page, opened from the "Drop Rate" button (`ProbabilityUrl` in the manifest). We do not have that page. What the shop texts publish:

| Source                                     | Published                                                                |
| ------------------------------------------ | ------------------------------------------------------------------------ |
| Starter packs (`lcd` 63214001 to 63214003) | 75% / 20% / 5% for the lowest, middle and highest of three grades        |
| Premium packs                              | One guaranteed card, by size: R, S or A                                  |
| Special offers                             | "2x", "3x", "5x" or "10x" chance for prism, compared to the default pack |
| Special offers                             | "Prism Cards have a 33% chance", "50% chance"                            |

`gcd` 2001 is `[0.6,0.3,0.1]` and the client never reads it. Its purpose is unknown.

Ours are in `cards/odds.ts`, and the "Drop Rate" button opens our page `/odds`, which is made from them:

|              | C   | B   | A    | S    | R    | Prism |
| ------------ | --- | --- | ---- | ---- | ---- | ----- |
| Normal pack  | 75% | 20% | 4.5% | 0.5% | 0    | 5%    |
| Premium pack | 0   | 75% | 20%  | 4.5% | 0.5% | 5%    |
| Prism pack   | 0   | 75% | 20%  | 4.5% | 0.5% | 100%  |

- **Grades** follow the official 75 / 20 / 5 split, with the last 5% shared between the two best ones. A normal card costs 1,000 RP and sells for 333 on average, so packs cannot be sold back at a profit.
- **Prism is 5%**, because the largest multiplier offered is 10x and the highest chance advertised for a mixed pack is 50%. Equal weights in `cdd` would give 50%, which contradicts the "5x" offers.
- **Each card** gets a grade first, then prism or normal, then one card of that type by `percentage`.
- **The guarantee:** if no card reaches the promised grade, the last one is raised to exactly that grade. A Premium Pack 30 holds 1.01 R cards on average.
- Prism packs are not in the shop. They are a [prize](#prizes).

### Limited packs

While a limited theme is on, the shop sells a pack of ten and a single card of it, for diamonds (`CardPacks.buyLimited`). The admin panel sets the days, the prices (150 and 15 at first), how many singles a player can buy a day (10), and the share of limited cards (20%).

- Each card has the grade odds of a premium pack. It is from the limited theme with the published chance, and otherwise from the usual list.
- A pack of ten holds at least one card of the theme and one card of grade S or better. Prism has 10% there, because the shop texts promise "2x". A single card has 5% and no promise.

[shop.md](shop.md#recommended-offers) has the call and how the offers get into the tables.

### Points and pity

- No pity counter exists in the client or the tables.
- **Point rewards** (`pre`) were a separate system: buying certain limited offers earned points (`rcs.getPoint`, counted for the `pre` row in `rcs.pointReward`), and 200 or 250 of them paid for one R card of the player's choice (one row gave a random box for 60). All 63 rows ended by 28 March 2024, and our offers give no points.
- `Store.getStoreCardPackPoint` runs at login with `true`, and with `false` in the shop. The server answers `[]`. An active row would look like this:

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

When `isAvailable` is true, the client opens the choice and calls `getPointReward`, with null instead of a card if there is nothing to choose. That call is not built, and gets -1000.

## 4. Upgrading

`cards/Upgrades.ts` holds the rules.

### Which call

The client decides by the level of the target:

| Target                  | Call                              | Effect               | Chance     |
| ----------------------- | --------------------------------- | -------------------- | ---------- |
| Below its maximum level | `intensify` with 1 to 5 materials | +1 level per success | from `cid` |
| C, B, A or S at level 5 | `upgrade` with 1 material         | next grade, level 1  | 100%       |
| R at level 50           | none                              |                      |            |

The maximum of 5 materials is `gcd` 11001. The target can be equipped, locked or the favourite, but not a power-up card.

### Materials

| Rule                            | `intensify`        | `upgrade` |
| ------------------------------- | ------------------ | --------- |
| Not the target itself           | yes                | yes       |
| Not equipped, not locked        | yes                | yes       |
| Not the player's favourite card | yes                | yes       |
| Same member (`artistID`)        | no, any card works | **yes**   |
| Same grade and level            | no                 | **yes**   |
| Power-up cards allowed          | yes                | no        |

`artistID` is unique to one member of one group, so "same member" also means the same group. The theme can differ, and so can prism.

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

- Rows for C5, B5, A5 and S5 have chance -1, and anything past R50 has -2: both mean "not allowed". The R50 row has normal chances, but the client never offers it. The server goes by the level, not by the table.
- The `upgrade` price is in the row of the target: **2,500** (C5), **5,000** (B5), **10,000** (A5) and **20,000** (S5).
- **Power-up cards** use `cdd.intensifyPercentage` (100, 70, 50, 30 or 10) as the chance and **cost 0 RP**. The client's price for them is a constant that is never set, and the shop text promises "without any resource usage". Seen live on 2026-12-25 with a 100% card: the game shows a price of 0 and the chance "Very high". Players get them as a [prize](#prizes).
- **Each material is one separate attempt**, in the order sent. The client adds the chances up on screen, but shows one result per material.
- Every attempt of a call uses the row of the level the target had at the start. Those are the odds the player saw, and the client charges the same way.

### `probabilityRate` and `priceRate`

These come from an event that the server announces with `Promotion.getGMEventInfo` (type 1 is chance, type 2 is price). Without one, both are `1.0`.

|                   | Value                 | Effect                                                                            |
| ----------------- | --------------------- | --------------------------------------------------------------------------------- |
| `probabilityRate` | 1                     | none                                                                              |
|                   | above 1, such as 200  | `1 - (1 - p) ^ (rate / 100)`, so 200 is like trying twice. Not for power-up cards |
| `priceRate`       | 1                     | none                                                                              |
|                   | any other, such as 50 | `trunc(price - price * rate / 100)`, so 50 is half price                          |

Events are not built: the list is always empty, and the server answers -9014 to anything but 1 and 1. The client then shows "Event period is refreshed" and restarts, which fetches the current event. An event would have to be computed from the server's own settings, never from these values.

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

For each entry of `intensifyResult`, the client removes the material at that position, **whatever the result**, and takes that material's price. So failed attempts cost the material and the RP, and the number of entries decides how much is consumed. An aborted entry is charged too, but not shown.

**When the target reaches its maximum level, the server stops and sends a shorter list.** The leftover materials stay with the player, and cost nothing. It never sends 2, because how the original used "aborted" is unknown.

### `CardInventory.upgrade`, params `[uid, token, objectID, materialObjectID, priceRate]`

The reply is the same, with `"intensifyResult":[0]` and the card in its new grade.

- The screen always promises 100%, so there is no failure. An empty `intensifyResult` would leave the material and the RP on the client.
- The first card stays and the second is consumed.
- The new grade starts at level 1. That the original did the same is **unconfirmed**. The client accepts any level, but every price and chance table fits it.
- A new grade is followed by `CardBook.regist` for that card.

**Stats** are rolled again once, for the final level, and stay as they were if every attempt failed. The score ranges of levels and grades never overlap, so a new score is always higher. Energy rises the same way up to R, where it is 100 at every level.

## 5. Theme change

### `CardInventory.changeTheme`, params `[uid, token, objectID]`

Turns a card into another random theme of the same member, for one theme changer. Players get those in the shop (as "theme exchanger") and as gifts from the admin panel.

The reply is `{"card":{...}}` with the full card, as in `intensify`.

- The client takes 1 from `themeChanger`, removes the old card and adds the new one. The server keeps the `objectID`, so the deck and the favourite stay intact.
- **Candidates:** cards of the same `artistID` in a theme with `tmd.themePercentage` of 1 or more, except the current theme, weighted by that number. All regular themes have 20, and limited themes have 0. As in packs, the player's game has to know the card.
- A limited theme card can be changed, and becomes a normal theme for good. The client warns about it first.
- Grade and level stay: the item text says "the level of your current card will be kept, only the theme being changed". The server also keeps the stats, and a prism card stays prism.
- Locked cards and power-up cards are refused.
- -7013 means there is no candidate, which is the case for members with a single normal theme.
- Three original themes in `tmd` (22002, 22003 and 23003) have no cards.

## 6. Selling and locking

`csd` has one price per grade. **Level, stats, theme and prism do not matter.** The money goes to `freeRhythmPoint`.

| C   | B   | A     | S     | R     |
| --- | --- | ----- | ----- | ----- |
| 200 | 600 | 1,200 | 1,800 | 2,400 |

### `CardInventory.sell`, params `[uid, token, objectID]`

### `CardInventory.sells`, params `[uid, token, "[1,2,3]"]`

The client removes the cards and adds the total by itself.

| Restriction    | `sell` on the client | `sells` on the client | Server             |
| -------------- | -------------------- | --------------------- | ------------------ |
| Locked         | refused              | skipped               | whole call refused |
| Equipped       | no button            | skipped               | whole call refused |
| Favourite card | refused              | skipped               | whole call refused |
| Power-up card  | cannot be opened     | skipped               | whole call refused |
| Cards per call | 1                    | up to 100             | up to 100          |

The bundle filters (highest grade, highest level, prism, limited themes) are applied on the client only. Selling does not remove anything from the card book.

### `CardInventory.lock`, params `[uid, token, objectID, isLock]`

### `CardInventory.multiLock`, params `[uid, token, "[1,2,3]", isLock]`

The client sets `isLock` on the listed cards. `multiLock` is used from the theme screen. Both calls set a state, so repeating them is harmless.

## 7. Inventory space

- The base is **200 cards** (`gcd` 4). Every owned card counts, including equipped and power-up cards.
- `maxCardInvenCount` in the login reply is the limit, and `cardInvenExpandCount` is the number of bought slots.
- Slots could also be a reward (`item` 3), for which the client raises only the limit. Not built: the server stores one number, so the limit is always 200 plus the bought slots.

### `Store.buyInvenExpand`, params `[uid, token]`

The price comes from the `ces` row whose `currentExpandCount` equals the player's `cardInvenExpandCount`. Each purchase adds 20 to both numbers, and takes the diamonds.

| Slots already bought | Price |
| -------------------- | ----- |
| 0 to 60              | 5     |
| 80 to 140            | 10    |
| 160 to 220           | 20    |
| 240 to 300           | 30    |
| 320 to 380           | 40    |
| 400 to 1,680         | 50    |

After 1,700 bought slots there is no row, and the server answers -6006. That is 1,900 cards in total, and 3,670 diamonds. The shop shows a higher maximum of 2,700, from `gcd` 5, which cannot be reached.

### When it is full

- **Packs:** the client refuses before calling if `cards + quantity + bonusQuantity` is above the limit. The server answers -7010.
- **Limited packs:** the client does not check these, and shows "Please check your network status" for a -7010. So the server sells the pack, and the cards go to the mailbox like those of a reward. The game says so, and then "Purchase successful" (**seen live**).
- **Rewards:** if the cards of a reward do not all fit, they go to the mailbox together, already drawn, so that waiting cannot change the result (`economy/Rewards.ts`). They are left out of the reply, which pushes two messages:

```json
{
  "code": 1000,
  "result": [],
  "invoke": [
    { "method": "sendCardPackInPostBox", "params": [] },
    { "method": "exceedMaxCardInventory", "params": [] }
  ]
}
```

`exceedMaxCardInventory` shows "The new cards are moved to your message inbox" when the reward popups close. It also does so with an empty reward list (**seen live** with a box of an event). `sendCardPackInPostBox` marks the message box as new.

The message has the subject and description `Locale@2`, which is text 2 of `lcd`: "This card has been moved to message box, because there's no slot left in your card inventory." [shop.md](shop.md#6-mailbox) has the mailbox.

**Not `Locale@1`,** although that text is the same in every language. The client recognises a message by this exact subject. When it loads a new one, it remembers to say that the inventory is full (`MessageControl.IsNewInventoryFullMessage`), and does that the next time it shows cards. After `exceedMaxCardInventory` that is a second time, and often wrong, because the player has bought slots by then (**seen live**).

## 8. Card book

The book remembers the best grade ever owned of each card code. Normal and prism cards are separate entries. `cards/CardBook.ts` updates it whenever a card is given or changes, so it does not depend on what the client reports.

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

| Key               | Meaning                                                                      |
| ----------------- | ---------------------------------------------------------------------------- |
| `card`            | One entry per card code, with the best grade                                 |
| `themePointList`  | Points of each theme. The client does not calculate them                     |
| `cardRewardCode`  | Code of the **next** card achievement to claim. Starts at 0                  |
| `themeRewardCode` | Code of the next theme achievement. **Starts at 1000**, not 0                |
| `totalBuff`       | Shown as "Total Buff Score Obtained". No row of `cac` grants any, so it is 0 |

A code that is not in `cac` for that type means "everything claimed", which is 100 and 1100 after the last ones. Sending 0 for `themeRewardCode` would hide all theme rewards.

### `CardBook.regist`, params `[uid, token, "[101,102]"]`

The client sends the `objectID`s of cards that are new to its book or have a better grade. It does so after a pack, an upgrade, a theme change and any reward, and at login for cards the book lacks.

```json
{ "code": 1000, "result": [{ "groupID": 1001, "themeID": 1001, "themePoint": 3 }], "invoke": [] }
```

- `themePoint` **replaces** the old value. The server ignores the list, and sends the total of every theme the player has a card of. So a client that skips or repeats the call changes nothing.
- `[]` is the smallest valid result.
- **This call must never fail**, because the client then reports a purchase that worked as failed.

### Points

|              | Rule                                                                              |
| ------------ | --------------------------------------------------------------------------------- |
| Card points  | 1 per entry in the book (`cap` code 0). The client counts them itself             |
| Theme points | For each complete theme, by grade: C 3, B 5, A 7, S 10, R 15 (`cap` codes 1 to 5) |

- The client sums those five to get the most a theme can give, which is **40**. So the grades add up: a theme complete in B gives 3 + 5 = 8, and one complete in R gives 40. The text reads "Add points by matching your Themes in C~R Grades".
- We count a theme as complete in a grade when the player has had a card of at least that grade, normal or prism, for every member with a card in the theme. One set of 40 per theme fits the client's total, but which cards the original counted is **unconfirmed**.
- Power-up cards never count.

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

- Type 0 pays free diamonds (`item` 9) and type 1 free RP (`item` 10). `cac.rewardItem` uses its own numbers for these, 2 and 4.
- The client claims one level at a time and moves to the next code by itself.
- The server only accepts the player's next code, and counts the points itself. With too few it answers -7019.

### Favourite groups

- `setFavoriteGroup` stores up to 5 group codes. The client sends it when the player leaves the card book, if the list changed, and at login if a change was not saved yet. The server ignores codes that do not exist.
- `getFavoriteGroup` returns them as a bare array, such as `[1001,2001]`. The client asks at login, after its own `CardBook.getList`, and only if the phone has no saved list. Login does not wait for the answer.

## 9. The reward object

Every call that gives something returns a list of these.

| Key                  | Type   | Meaning                                                 |
| -------------------- | ------ | ------------------------------------------------------- |
| `tag`                | string | Some screens only show certain tags. The shop shows all |
| `item`               | int    | What it is, from `PaymentCategory` below                |
| `quantity`           | int    | The amount. For packs, the pack size                    |
| `context`            | array  | Details, by category. **Must be an array**              |
| `providableItemCode` | int    | Only read for `item` 95. Send 0 otherwise               |

We send the numbers in **bold** (`economy/rewardView.ts`).

| `item`                                        | Reward                         | `context`                                                               | Client credits it                 |
| --------------------------------------------- | ------------------------------ | ----------------------------------------------------------------------- | --------------------------------- |
| 4, **9**                                      | Diamonds, paid and free        | `[]`                                                                    | when the popup closes             |
| 5, **10**                                     | RP, paid and free              | `[]`                                                                    | when the popup closes             |
| 6, **11**                                     | Headphones, paid and free      | `[]`                                                                    | when the popup closes             |
| 12, 13                                        | Dalcom coins, paid and free    | `[]`                                                                    | when the popup closes             |
| 7                                             | Nickname change                | `[]`                                                                    | when the popup closes             |
| **14**                                        | Theme changer                  | `[]`                                                                    | when the popup closes             |
| 3                                             | Inventory slots                | `[]`                                                                    | when the popup closes, limit only |
| **0**, 92 to 94                               | Normal pack                    | cards                                                                   | at once                           |
| **1**, **29** to **31**, 69 to 80, 101 to 104 | Premium pack                   | cards                                                                   | at once                           |
| **85** to **88**                              | Premium pack, "LE Pack"        | cards                                                                   | at once                           |
| **64**, 65 to 67                              | Prism pack                     | cards                                                                   | at once                           |
| **97** to **100**                             | Prism pack, "Prism LE Pack"    | cards                                                                   | at once                           |
| 18 to 21, 39 to 50                            | Year pack                      | cards                                                                   | at once                           |
| **2**, 8, 17, 54, 55, 63, 81, 82              | Single or special cards        | cards                                                                   | at once                           |
| **68**, **84**                                | Prism cards, limited cards     | cards                                                                   | at once                           |
| **15**                                        | Power-up cards                 | cards, all with the same code                                           | at once                           |
| 89, 90                                        | Free pack from an ad           | cards                                                                   | at once                           |
| 16, 32, 33                                    | Card, artist and group tickets | `{"category":16,"code":0,"count":1}`                                    | at once                           |
| 25                                            | Jump-up ticket                 | same                                                                    | at once                           |
| **27**                                        | Profile pictures               | `{"objectID":1,"owner":1,"profileCode":1001,"createdAt":1766534400000}` | at once                           |
| **56**                                        | Lobby background               | `{"bgCode":1}`                                                          | at once                           |
| 57                                            | Live theme card                | `{"code":1,"objectID":1}`                                               | at once                           |
| 58, 59                                        | Video, sound                   | `{"code":1}`                                                            | at once                           |
| 60                                            | Star pass points               | `[{"starPassID"}]`, see [star-passes.md](star-passes.md)                |                                   |
| 62                                            | Choice of a limited card       | `{"grade":4,"themeList":["2007"],"isLimited":false}`                    | opens the choice                  |
| **83**, 91                                    | Artist pack, and package       | `{"owner":1,"artistPackCode":1,"createdAt":1766534400000}`              | at once                           |
| **95**                                        | Event card choice              | `[]`, uses `providableItemCode`                                         | says that it is in the mailbox    |
| 26, **28**                                    | Membership, random box         |                                                                         | **ignored**, 28 only in messages  |

- Several entries of the same currency add up and show as one total. We merge them into one entry anyway.
- **Cards** are the full object from [song-loop.md](song-loop.md), as in the pack example. An unknown `cardID` throws. An empty `context` shows nothing, even with a `quantity`.
- **Packs and single cards have several numbers.** The sizes 1, 5, 10 and 30 each have one for premium packs (1, 29, 30, 31), LE Packs (85 to 88) and Prism LE Packs (97 to 100). They decide the name in the mailbox. The picture of the pack goes by `quantity`, and LE Packs have their own.
- **Power-up cards** are owned cards with codes 30001 (100%), 30002 (70%), 30003 (50%), 30004 (30%) and 30005 (10%). Which grade, level and stats the originals had is unknown. Ours are C cards of level 1. The client takes the picture and the percentage of one entry from its first card, so each kind needs an entry of its own.
- **How power-up cards look** (seen live on 2026-12-25): a coloured card with the percentage and no grade or name. The inventory has them after all other cards, and they cannot be opened there. They only appear large when the player gets them, and when they are about to be used. "Sell All" and "Recommended Material" leave them out.
- **Profile pictures** come as one entry with the whole set and **`quantity` 1**. The client looks for as many sets as `quantity` says, and hangs if there are fewer. It shows the pictures of all sets together. Their `objectID` is never read, so we send the code.
- **Duplicates:** if the player already owns a wallpaper or a profile picture, they get diamonds for it: 400 for a wallpaper and 30 for each picture. The amounts are from the game's own texts (`lcd` 186001005 and 186001007). They stay the same if the player paid less for it in [an offer](shop.md#recommended-offers). The entry has the tag `duplicateItemReward` and `item` 9, and the reply pushes `duplidateBg` or `duplidateProfile` with the codes as parameters. The client shows what the player got as usual, then a popup with the diamonds, and adds them when it closes. Seen live on 2026-12-25, also with several at once.

### Prizes

A prize is something a player is promised, before chance has decided anything. `packages/content/src/prizes.ts` describes all kinds, for the server and the admin panel:

| Kind            | What it is                                                                                            |
| --------------- | ----------------------------------------------------------------------------------------------------- |
| `currency`      | Diamonds, rhythm points or headphones, always free ones                                               |
| `theme_changer` | Theme exchangers                                                                                      |
| `single_cards`  | Cards of one grade, from a pool, only prism cards or with the usual 5%                                |
| `pack`          | A normal, premium or prism pack of 1, 5, 10 or 30, from a pool                                        |
| `power_ups`     | Power-up cards with the same chance                                                                   |
| `background`    | A [wallpaper](shop.md#lobby-wallpapers), by its number in `lbg`, but none that is free for everyone   |
| `profile_set`   | A set of profile pictures, by its number, which is `eventType` in `prd`                               |
| `card_choice`   | A message from which the player [picks a card](shop.md#messages-with-a-choice)                        |
| `box`           | One of several other prizes, each with a weight. It cannot hold a choice, which needs its own message |

- **A pool** says which cards can appear (`cards/pools.ts`): all regular themes, all limited ones, one theme, one album or one artist. Albums and artists only have their regular cards. As everywhere, players only get cards that their game knows.
- **The pool of all limited themes** has every limited theme that was published. A theme whose first days on the schedule are still to come is left out until they begin.
- **`Rewards.give`** draws the cards, opens boxes, and adds everything to what the player owns. It returns what to put in the reply. Cards without room go to the mailbox, and so do choices.
- **Wallpapers and sets of the panel** can be prizes like the original ones. A mission, pass or offer that names a new one waits until it is published, and players only get it once their game knows it.
- **Prizes can also wait in a message** without being drawn, such as gifts from the panel. They are drawn when the player takes them. If the cards do not fit then, they stay in the message as they were drawn.
- **Attendance calendars** and the gifts for new and returning players take fewer kinds, `CalendarPrize`: no wallpapers, profile pictures or boxes, [because of their tags](missions.md#calendars-of-events-and-for-new-players).
- **`economy/originalPrizes.ts`** turns the rewards of the original tables into prizes: missions and the league by `item`, attendance and star passes by picture, and the gifts for returning players by the number of their text. `originalPrizes.test.ts` compares them with the names in the game, and gives each one to a player.

The original tables contradict themselves in some places:

| Where                                                                       | What we give                                                                         |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| "Limited Theme R Grade Card" and others in `emd`                            | Prism cards. The Korean name and most pictures say so, only the English one does not |
| Event 76, `emd` 2014: wallpaper 80061                                       | 80062, "You know you know", as the name says. 80061 is the one of the event before   |
| Events 27 and 57: an A card of Kim Lip and of [&]                           | That, although the themes of these events belong to other albums                     |
| Event 53, `emd` 1373: "Premium Pack" with number and picture of a card pack | A normal pack, as in the same place of similar events                                |
| `cad`: "Premium Pack 5" with the picture of a card pack                     | A premium pack, as the name says                                                     |

**LE Packs** are what the game calls packs with limited themes in the mailbox. The original odds are lost. The texts of the events only say that "Limited Themes appear from Limited Theme Premium Pack", and shop texts promise them "with a guarantee". So every card in ours is from a limited theme, all of them equally likely, with the grades and promises of an ordinary premium or prism pack.

**Concert boxes** are the five boxes of events 74 and 75. The help of the events says what is in them, but not the odds. Ours are in `cards/odds.ts` and on `/odds`:

| Box                 | Contents                                                                                                                |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Concert Ticket      | 2,500 RP (40%), 5,000 (30%), 7,500 (20%), 10,000 (10%)                                                                  |
| Concert Goods       | 2 A cards (40%), 1 S card (25%), Premium Pack 5 (25%), Premium Pack 10 (10%)                                            |
| Concert Light Stick | Power-up cards: 1 to 4 of 30% (50%), 1 to 3 of 50% (30%), 1 or 2 of 70% (15%), 1 of 100% (5%). Each number is as likely |
| Concert Gift        | Card Pack 5 (70%), Card Pack 10 (30%)                                                                                   |
| Concert CD          | Premium Pack 5 (70%), Premium Pack 10 (30%)                                                                             |

The boxes of the collecting events are another matter: the game's texts do have their [odds](missions.md#collecting-events).

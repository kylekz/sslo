# Star passes

For two to four weeks, missions give points, points give levels, and each level has a free reward and one for owners of the premium pass. The original game sold that for real money. Ours costs diamonds, in the shop.

Facts about the game were read from `libil2cpp.so`, the tables and the in-game texts. **Nothing here is seen live yet**, unless it says so. **Unconfirmed** marks a guess. Files are below `apps/server/src`. Read [missions.md](missions.md) first: a pass is a kind of [event with runs](missions.md#an-event-and-its-runs), and its missions count by [the same rules](missions.md#how-the-server-counts).

The game says "Tier" for a level. The panel and these documents say level. [admin.md](admin.md#star-passes) explains how staff make a pass and run it.

**Pictures:** the banner has 1136 × 260 pixels, a preview 190 × 201, and the one for the shop 230 × 200. The game adds its language to the names of the first two.

## What must stay true

1. **`passSku` is never null, and no two rows have the same.** The game puts all of them into a dictionary at login (`StoreControl.PutApiInfo`), and stops at the second one.
2. **`spi` has a row for each pass and device that is loaded and never on sale.** Without one, the button for the premium pass throws. With one that is on sale, it would start a real purchase.
3. **`tier` is between 1 and the last level.** The game looks up the level in its table without checking.
4. **The last level has a preview picture.** The game looks for one from there down, and throws if there is none.
5. **A pass has daily missions, and weeks without gaps.** The tabs are counted from 0 for the daily ones.

## Points and levels

- **Players start on level 1**, so its rewards are there from the beginning.
- `experience` in the reply is **every point that the player ever got**, not only those of the level. The game subtracts `passCumulativeExperience` of the level (`StarPassControl.DataInfo.GetCurrentExperience`).
- `passExperience` is what it takes from a level to the next. That of the last level only fills the bar.
- The server only keeps the points, and works out the level (`levelAt` in `packages/content/src/passes.ts`). Points above the last level count, but the reply stops at a full bar. The game keeps them in 16 bits, so a pass cannot ask for more than 32,767.

## Missions

- **Daily missions** belong to a weekday, `dailyMissionType` 0 for Sunday to 6, and come back every week. The game only shows those of its own weekday.
- **Weekly missions** belong to a week of the pass, `weeklyMissionType` 1 to 4. There are no more tabs. Weeks change on the weekday that the pass began on. A week that has not begun shows a lock, because the server sends none of its missions.
- **Days and weeks change at midnight in Korea,** not at 02:00 like those of all other missions (`StarPassControl.SetRefreshTime`). That is when the game asks again.
- **Weekly missions stay until the pass ends.** How the original did it is **unconfirmed**. A week that is over would show a lock again without them.
- Daily missions that were not claimed on their day are lost.
- They give points and nothing else. A mission of a pass cannot count others.

## The premium pass

- **It is an offer in the shop,** with a code of 2,000 plus the ID of the run, in tab 102. That tab was for packages that ended, and is called "Star Pass" while there is a pass (`content/passTables.ts`).
- **1,000 diamonds** is the standard price, and each pass can have its own.
- **Players are at least on level 10 after buying it.** Those who are further stay where they are, as the original texts say. So it is worth more the earlier somebody buys it: the points up to level 10 are a present, and everything earned later comes on top.
- Rewards of levels that were reached before can be taken as well.
- Each player can buy it once in each run. `Store.getBuyCount` has a row for it, so the shop shows it as sold out.

**How the game notices it.** Nothing tells the game that the premium side is open, except `StarPass.getPassStatus`. The reply to the purchase holds the points up to level 10, as `item` 60 with the number of the pass:

```json
{
  "tag": "starPass",
  "item": 60,
  "quantity": 380,
  "context": [{ "starPassID": 10003 }],
  "providableItemCode": 0
}
```

- For points, the game asks for the status again and takes over the whole reply, also `premium` (`ProvideControl.AddTierPoint`).
- **That only works if the player has looked into a pass since the game started.** Before that, no pass is "the current one", and the game drops the points without a word. The premium side then opens after a restart. The text of the offer says so, and the button inside of the pass sends players to the shop, so they have usually looked.
- After the refresh, the game compares levels that it only knows once a mission of the pass was claimed. Without that, it throws, but only after it has the new status and has closed the loading screen. The network code catches it.
- **A quantity of 0 is a silent refresh.** No popup opens. Players above level 10 get it when they buy the premium pass.

**The button for the premium pass** opens the notice 102, "The sale period has ended.", because our rows in `spi` start in the year 2100. No other notice uses that text (181450033). It says instead that the premium pass is in the shop.

## Buying levels

`tierPrice` diamonds for each level, 100 in all original passes. The points that a player has on their level come along, so nobody loses any.

## Rewards

- A level shows its rewards only as a picture (`erd`) and a number. `content/rewardLooks.ts` uses the pictures that the original passes had for the same thing, and one of its kind otherwise. Wallpapers and profile pictures are a present, so give their level a preview.
- **A level can have no free reward.** Then `freePassRewardQuantity` is null, and the server says that it is taken. Otherwise, the game goes on showing the red dot.
- **Previews:** the game shows the next level with a picture to owners of the premium pass, and the last one to everyone else.
- **A choice between cards** waits in the mailbox, and the reply names it. See [cards.md](cards.md#prizes).
- **Cards that do not fit** go to the mailbox. If nothing is left for the reply, it holds 0 points, because the game does not mark anything as taken for an empty list (`GetTierRewardAll`).
- **Rewards that nobody took before the end are lost.** The game says that the event is over.

## Calls

`uid` and `token` come first, as in every call. The number of a pass is that of its run, 10,000 plus the ID.

### `StarPass.getPassStatus`

At login (step 16), when a pass begins or ends, and after points. One entry for each pass that is on:

```json
{
  "starPassID": 10003,
  "tier": 3,
  "experience": 250,
  "premium": false,
  "createdAt": 1798174800000,
  "tierRewards": [{ "tier": 1, "freePassReward": true, "premiumPassReward": false }]
}
```

- `tierRewards` needs every level, and `true` means taken. The game marks rewards in this list itself.
- **Without a pass, the answer has to be -15001.** The game never goes on after an empty list.

### `StarPass.getMissionList`

After the status, and at midnight. A bare array with missions in the form of [`getMissionList`](missions.md#missiongetmissionlist-params-uid-token), with `category` 3 for daily and 4 for weekly ones, and `starPassID`. `code` is a row of `pms`. An unknown one stops the login.

### `StarPass.getMissionReward`, params `[progressId]`

```json
{ "reward": [{ "item": 60, "quantity": 100 }], "previousTier": 2, "currentTier": 3 }
```

The entry in `reward` is the one above. The game needs both levels to say "Tier Up!".

### `StarPass.getTierReward`, params `[tier, premium, starPassID]`, and `getTierRewardAll`, params `[starPassID]`

`{"reward":[…]}` with [reward objects](cards.md#9-the-reward-object). The tag is not checked.

### `StarPass.buyTier`, params `[tier, starPassID]`

`tier` is the level to be on afterwards. The answer is `{"starPassStatus":{…}}` with one entry as above. The game takes the diamonds from its own balance.

### Error codes

| Code                     | Effect                                                                              |
| ------------------------ | ----------------------------------------------------------------------------------- |
| -15001                   | "The event period has already ended.", and the pass closes. For a pass that is over |
| -15004                   | Draws the levels again, without a word. For a reward that is taken already          |
| Any other, such as -1000 | Popup and restart. Also if the levels changed since the login                       |

## The tables

| Table        | Rows for a run that is not over                                       |
| ------------ | --------------------------------------------------------------------- |
| `emt`        | One with `eventType` 3. Those of runs that are over stay              |
| `sps`        | One, with the dates, the number of levels and the price of a level    |
| `fpr`, `ppr` | One for each level. `code` counts from 10,001 in each publication     |
| `pms`        | One for each mission, counted the same way                            |
| `spi`        | One for iPhones and one for Android, for real money and never on sale |
| `rcs`        | The offer for diamonds                                                |
| `smp`        | Tab 102 gets the name "Star Pass"                                     |

## The original passes

All 11 are in the retail seed (`seed/starPasses.ts`), with 460 levels and 553 missions. `originalPasses.test.ts` compares them with the game's files, and plays one from the first mission to the last reward. Their missions could fill every one of them:

| Pass                      | Weeks | Levels | Points from missions | The last level needs | Days it takes |
| ------------------------- | ----- | ------ | -------------------- | -------------------- | ------------- |
| 0, STAR PASS (LOONA)      | 4     | 60     | 13,450               | 10,600               | 22            |
| 1, Christmas              | 3     | 50     | 7,050                | 4,960                | 15            |
| 2, Valentine's Day        | 2     | 40     | 4,750                | 3,430                | 8             |
| 3, Spring                 | 2     | 30     | 4,750                | 3,280                | 8             |
| 4, Spring Festival        | 2     | 40     | 4,750                | 3,430                | 8             |
| 5, Family Month           | 2     | 30     | 4,750                | 3,280                | 8             |
| 6, Summer                 | 3     | 50     | 7,050                | 4,960                | 15            |
| 7, Chuseok                | 3     | 50     | 7,050                | 4,960                | 15            |
| 8, 1st Anniversary, daily | 2     | 30     | 6,000                | 4,300                | 11            |
| 9, 1st Anniversary        | 2     | 30     | 4,250                | 3,280                | 9             |
| 10, Halloween             | 3     | 50     | 5,800                | 4,960                | 17            |

- Pass 8 has four daily missions of 100 points and no weekly ones. Its premium side doubles the free rewards.
- Pass 10 only has weekly missions for two of its three weeks.

**What we corrected:**

- Seven missions of pass 3 say "upgrade not included", while their conditions count upgrades. The text wins.
- Pass 3 has 7 instead of 0 for Sunday, so the game never showed its missions on Sundays.
- The help lost its lines about which limited themes are left out, and that cards expire after 14 days.

## Our own values

| What                                     | Value                                  | Where                                      |
| ---------------------------------------- | -------------------------------------- | ------------------------------------------ |
| Premium pass                             | 1,000 diamonds                         | `seed/starPasses.ts`, and the panel        |
| Level after buying it                    | 10, or the last one if there are fewer | `PREMIUM_LEVEL` in `passes.ts`, in content |
| Most levels, weeks and missions of a day | 100, 4 and 20                          | The same file                              |

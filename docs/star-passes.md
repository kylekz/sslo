# Star passes

For two to four weeks, missions give points, points give levels, and each level has a free reward and one for owners of the premium pass. The original game sold that for real money. Ours costs diamonds, in the shop.

Facts about the game were read from `libil2cpp.so`, the tables and the in-game texts. **Seen live** marks what the game confirmed in the Android emulator on December 25, 2026, with five of the original passes. The iPhone was not tried. **Unconfirmed** marks a guess. Files are below `apps/server/src`. Read [missions.md](missions.md) first: a pass is a kind of [event with runs](missions.md#an-event-and-its-runs), and its missions count by [the same rules](missions.md#how-the-server-counts).

**In the game** (**seen live**): while a pass is on, the lobby has a button "Star Pass". It opens a list with a banner for each pass, with the time that is left and a magnifier for the help. A pass has a tab for the levels and one for the missions. When a mission is done, a message slides in, also on the result screen of a song.

**A pass begins and ends by itself in the game** (**seen live**). In the lobby, the button comes and goes at that minute. The list can be empty the first time somebody opens it then, and has the pass the next time. If a pass is open when it ends, the game says so and goes back to the lobby.

The game says "Tier" for a level. The panel and these documents say level. [admin.md](admin.md#star-passes) explains how staff make a pass and run it.

**Pictures:** the banner has 1136 × 260 pixels, a preview 190 × 201, and the one for the shop 230 × 200. The game adds its language to the names of the first two.

**The help** is centred, and the game cuts lines of more than about 85 letters at both sides instead of breaking them well (**seen live**). So break long ones yourself, as the original texts do.

## What must stay true

1. **`passSku` is never null, and no two rows have the same.** The game puts all of them into a dictionary at login (`StoreControl.PutApiInfo`), and stops at the second one.
2. **`spi` has a row for each pass and device that is loaded and never on sale.** Without one, the button for the premium pass throws. With one that is on sale, it would start a real purchase.
3. **The game only gets points that it can take.** Points that do not come from a mission can stop all of its calls until a restart. See [how the game notices the premium pass](#the-premium-pass).
4. **`tier` is between 1 and the last level.** The game looks up the level in its table without checking.
5. **The last level has a preview picture.** The game looks for one from there down, and throws if there is none.
6. **A pass has daily missions, and weeks without gaps.** The tabs are counted from 0 for the daily ones. A weekday without missions is fine and shows an empty list (**seen live**).

## Points and levels

- **Players start on level 1**, so its rewards are there from the beginning (**seen live**).
- `experience` in the reply is **every point that the player ever got**, not only those of the level. The game subtracts `passCumulativeExperience` of the level (`StarPassControl.DataInfo.GetCurrentExperience`).
- `passExperience` is what it takes from a level to the next. That of the last level only fills the bar.
- The server only keeps the points, and works out the level (`levelAt` in `packages/content/src/passes.ts`). Points above the last level count, but the reply stops at a full bar (**seen live**). The game keeps them in 16 bits, so a pass cannot ask for more than 32,767.

## Missions

- **Daily missions** belong to a weekday, `dailyMissionType` 0 for Sunday to 6, and come back every week. The game only shows those of its own weekday.
- **Weekly missions** belong to a week of the pass, `weeklyMissionType` 1 to 4. There are no more tabs. Weeks change on the weekday that the pass began on. A week that has not begun shows a lock, because the server sends none of its missions (**seen live**).
- **Days and weeks change at midnight in Korea,** not at 02:00 like those of all other missions (`StarPassControl.SetRefreshTime`). An open pass says "Missions are refreshed due to the date change." and asks for them again (**seen live**). The server also sends those of the other day for five seconds before and after midnight, because the clock of the game is never quite the same.
- **Weekly missions stay until the pass ends.** How the original did it is **unconfirmed**. A week that is over would show a lock again without them.
- Daily missions that were not claimed on their day are lost.
- They give points and nothing else. A mission of a pass cannot count others.
- **If staff change or remove a mission,** it still counts and pays as before for players whose game shows it, until they open the game again (**seen live**). The pass screen could only tell them to restart it.
- **On its first day,** a pass that starts after a player got the attendance reward cannot count that any more (**seen live**).

## The premium pass

- **It is an offer in the shop,** with a code of 2,000 plus the ID of the run, in tab 102. That tab was for packages that ended, and is called "Star Pass" while there is a pass (`content/passTables.ts`).
- **1,000 diamonds** is the standard price, and each pass can have its own. The offer has the name of its pass, because the window that asks before a purchase shows nothing else.
- **Players are at least on level 10 after buying it.** Those who are further stay where they are, as the original texts say. So it is worth more the earlier somebody buys it: the points up to level 10 are a present, and everything earned later comes on top.
- Rewards of levels that were reached before can be taken as well.
- Each player can buy it once in each run. `Store.getBuyCount` has a row for it, so the shop shows it as sold out (**seen live**).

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

- For points, the game asks for the status again and takes over the whole reply, also `premium` (`ProvideControl.AddTierPoint`). The premium side opens at once (**seen live**).
- **Then it compares the levels before and after, and only knows them after `getMissionReward`.** Without a claimed mission it throws, and never makes another call until it restarts (**seen live**). It forgets the levels when it starts again, and when any pass begins or ends. It also looks at the pass that was opened last, and not at the one that was bought.
- **So the server only sends points if they are safe** (`canTakePoints` in `passes/StarPasses.ts`): the player has claimed a mission in every pass that is on since the last login, and no pass began or ended since.
- **Otherwise, the reply holds 0 rhythm points,** which show nothing (**seen live**). The pass still looks locked then. It catches up with the next claimed mission, or when the game starts again (**seen live**), and also with a bought level. The text of the offer says so. "Receive All" already gives the premium rewards before that.
- **A quantity of 0 is a silent refresh.** No popup opens (**seen live**). Players above level 10 get it when they buy the premium pass, if points are safe.

**The button for the premium pass** opens the notice 102, "The sale period has ended.", because our rows in `spi` start in the year 2100. No other notice uses that text (181450033). It says instead that the premium pass is in the shop. The game makes no call for it (**seen live**).

## Buying levels

`tierPrice` diamonds for each level, 100 in all original passes. The points that a player has on their level come along, so nobody loses any. The window only shows the premium rewards of these levels. On the last level, the button does nothing (**seen live**).

## Rewards

- A level shows its rewards only as a picture (`erd`) and a number. `content/rewardLooks.ts` uses the pictures that the original passes had for the same thing, and one of its kind otherwise. Wallpapers and profile pictures are a present, so give their level a preview.
- **A level can have no free reward.** Then `freePassRewardQuantity` is null, and the server says that it is taken. Otherwise, the game goes on showing the red dot.
- **Previews:** the game shows the next level with a picture to owners of the premium pass, and the last one to everyone else (**seen live**). It keeps the one it shows until the player is on that level. So whoever has just bought the pass still sees the last one, until the next start of the game. Of the original passes, only pass 0 has more than the last one.
- **A choice between cards** waits in the mailbox, and the reply names it (**seen live**). See [cards.md](cards.md#prizes).
- **Cards that do not fit** go to the mailbox. If nothing is left for the reply, it holds 0 rhythm points, because the game does not mark anything as taken for an empty list (`GetTierRewardAll`). The game says that the inventory is full, and ticks the reward (**seen live**).
- **Rewards that nobody took before the end** go to the [mailbox](#after-the-end). The game says that the event is over.

## After the end

**Every reward that a player has reached but not taken goes to the mailbox** (`passes/UntakenRewards.ts`). Premium rewards only go to players who bought the premium pass. Missions that nobody claimed give no points any more.

- **The mail is made when the player's game loads the mailbox:** at a login, each time the lobby opens, and when the player opens the mailbox. The game does none of that when an open pass closes at its end, so the mark on the mailbox comes a little later (**seen live**). So players who are away do not collect mail, and it stays for the usual 30 days from when they are back. It does not matter how long ago the pass ended, or whether the server was off then.
- **Nobody gets a reward twice.** A claim and the mail both hold the player's row, and both write to `pass_rewards`, whose key allows each reward once. All of it is one transaction. `pass_progress.settled_at` says that nothing is left, so the next time only costs one small query.
- **The server refuses claims from the minute that the pass ends,** by the publication that is live. From the same minute, its rewards can be sent. The game can show the pass for a few seconds longer.
- **The levels are those of the last publication in which the pass was on.** They are the last ones that somebody could claim, also if staff took the run off the schedule or changed the pass since. If they changed since the player logged in, the mail waits for the next login, because the game could not show new things.
- **If staff make a pass longer after its end,** rewards that were sent count as taken, and the game ticks them (**seen live**). What players reach from then on is sent at the new end. A pass that staff move to a later time is not over.
- **Equal things are put together:** each currency, theme exchangers, power-up cards of a kind, and single cards of the same kind and grade, up to 10 cards in a message. Packs, choices, wallpapers and pictures have a message each. The game writes "<Message>" in front of a set of pictures, so the subject says what it is. All rewards of an original pass are 44 messages at most, instead of 109.
- Cards are drawn when the player takes them, like in other mail. Limited themes stay available there after they left the schedule. Things that a player owns already turn into diamonds.

**Seen live** on December 25, 2026: a pass that ended while it was open, one that ended while the game was closed, and one that staff took off the schedule. A list of 46 messages, "Receive All" with too little room, where the rest stays, a choice between cards, and a set of pictures of which the player had some already.

## If staff end a pass early

The game shows a pass for as long as its own tables say. So the server goes on sending the levels and missions of one that staff ended or took off the schedule, until the player's next login. Its missions do not count any more. An open pass stays usable at midnight too (**seen live**).

Every claim gets -15001. The game says that the event has ended, and goes back to the lobby. The [rewards that were left](#after-the-end) are in the mailbox then. After "Purchase Tier" it says "Coming Soon" instead, and no diamonds are taken (**seen live**).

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

| Code                   | Effect                                                                                                            |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------- |
| -15001                 | "The event period has already ended.", and the pass closes. For a pass that is over. `buyTier` says "Coming Soon" |
| -15004                 | Draws the levels again, without a word. For a reward that is taken already                                        |
| Any other, also -13002 | "Please relaunch the application." -1000 also if the levels or their price changed since the login                |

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

# Song loop: lobby to result

How a player picks a song, equips cards, plays and sees the result, in the order it happens, and what our server does with each call.
Everything about the game was read from `libil2cpp.so` and the tables in `content/dump`. Song select, equipped cards, `stageStart`, `stageComplete`, the result screen and starting a song without cards were **seen live**, and so were stars, records and league scores that are still there after a restart. **Unconfirmed** marks what is inferred rather than read.

The general response rules are in [boot-flow.md](boot-flow.md). `uid` and `token` are the first two parameters of every call. On the server, `songs/SongCalls.ts` answers the calls and `songs/Songs.ts` holds the rules.

## Overview

| Step                  | Call                                                           | If it is wrong                             |
| --------------------- | -------------------------------------------------------------- | ------------------------------------------ |
| Open song select      | `Game.getFavorites`                                            | Failure or a null result: endless loading  |
| Tap the record button | `Game.getMyRecords`                                            | Null result or null list: endless loading  |
| Leave song select     | `Game.setFavorites`, only if favourites changed                |                                            |
| Card screen           | `CardInventory.equip`, `unequip`, `multiEquip`, `multiUnequip` |                                            |
| Start                 | downloads, ranking JSON, then `Game.stageStart`                | Codes -6002, -8026, -8028: endless loading |
| Finish                | `Game.stageComplete`                                           | `reward` null: endless loading             |
| Leave the result      | `LeagueWeekly.getRank`                                         | Failure: endless loading                   |

### Errors can hang

When a call fails, the client checks the code against a built-in list, which is in [cards.md](cards.md):

- **Listed codes** go to the call's own callback, with no popup. If that callback ignores failures, the screen hangs. `stageStart` and `rehearsalStageStart` ignore them.
- **Other negative codes**, such as -1000, show the generic error popup.

So the server refuses a start with -1000, for a song it does not know or without a headphone. The client already refuses at 0 headphones.

## 1. Song select

### `Game.getFavorites`, params `[uid, token]`

```json
{
  "code": 1000,
  "result": {
    "code": 0,
    "linkeds": [],
    "groups": [],
    "plays": [],
    "prevPlayGroups": [],
    "prevPlays": [],
    "prevPlayAlls": [],
    "prevLinkedAlls": []
  },
  "invoke": []
}
```

| Key                              | Type                         | Meaning                               | Our server                          |
| -------------------------------- | ---------------------------- | ------------------------------------- | ----------------------------------- |
| `linkeds`                        | song codes                   | Favourite songs                       | saved                               |
| `groups`                         | group codes                  | Favourite groups                      | saved                               |
| `plays`                          | `{"musicID":1001,"count":3}` | The player's play counts              | finished songs, rehearsals included |
| `prevPlays`                      | same                         | The player's most played, for sorting | the same list as `plays`            |
| `prevPlayAlls`, `prevLinkedAlls` | same                         | Everyone's most played and most liked | always empty                        |
| `prevPlayGroups`                 | `{"groupID":1001,"count":3}` | Most played groups                    | always empty                        |

These are not the C# field names. Any list can be missing, but `result` must be an object.

### `Game.setFavorites`, params `[uid, token, musicAdd, groupAdd, musicRemove, groupRemove]`

- Each list is a JSON string, such as `"[1001,1002]"`.
- Song and group codes overlap, so the order matters. It is not the order the method signature suggests.
- `result` can be null. The server ignores codes that do not exist.

### `Game.getMyRecords`, params `[uid, token, musicCode, "2026"]`

Monthly best scores of one song for one year.

```json
{
  "code": 1000,
  "result": {
    "myRecordList": [
      {
        "musicID": 1001,
        "highscore": 1234567,
        "easyScoreGrade": null,
        "normalScoreGrade": null,
        "hardScoreGrade": 7,
        "updatedAt": 1766534400000,
        "yearMonth": "202612",
        "cards": [{ "c": 1001, "g": 0, "l": 1 }]
      }
    ]
  },
  "invoke": []
}
```

- `yearMonth` is a string here. There is one entry for each month played.
- `{"myRecordList":[]}` is the smallest valid result.

### The "World Record" window

Opens from the window of the record button, and shows one [season](missions.md#world-records) at a time (**seen live**).

1. It sends `Game.getMyWorldRecords` for the current season.
2. Then it loads the ranking, `<season>/<musicCode>/latest.json`.
3. The arrows lead to the seasons that ended within the last 2 years. For each one it does the same again.

Without a season, it only asks for `-1/<musicCode>/latest.json`. **That has to stay a 404.** The window then says "World Record is currently not available." and "Pre-season" (**seen live**). Any other answer loads forever, also `[]`: the client adds the player's own score and looks up when the season started, and `wrc` has no season -1.

### `Game.getMyWorldRecords`, params `[uid, token, musicCode, season]`

```json
{
  "code": 1000,
  "result": {
    "rank": 0,
    "musicPlayCount": 0,
    "achievementCount": 3,
    "myRecordList": [
      {
        "musicID": 1001,
        "highscore": 3600000,
        "easyScoreGrade": null,
        "normalScoreGrade": null,
        "hardScoreGrade": 7,
        "updatedAt": 1797908400000,
        "yearMonth": "202612",
        "cards": [{ "c": 1001, "g": 0, "l": 1 }]
      }
    ]
  },
  "invoke": []
}
```

- **`rank` is counted from 0**, and is -1 without a score. The window only shows it if the player is not among the hundred in the list.
- `achievementCount` is the "Season Progress" on the reward page: for how many songs the player would get diamonds now. The page multiplies it by 30.
- `myRecordList` has the best result in the season, or is `[]`. **Null loads forever.**
- `musicPlayCount` is shown nowhere.

### Ranking JSON

`GET <MusicRankServerUrl><season>/<musicCode>/latest_first.json?t=<ms>`, and `latest.json` for the window

- `season` is the `seasonCode` of the season in `wrc` that is running, or `-1` if there is none: `/ranking/7/1001/latest_first.json`.
- `latest_first.json` is fetched when the player taps start, and again on the loading screen. The client keeps nothing, so the server keeps each answer for 15 seconds (`songs/RankingRoute.ts`).
- A 404 counts as an empty ranking. A 200 reply must be a JSON array, and `[]` is the smallest one. The code sets no timeout, so always answer.
- Both files are the same here: the best 100 players of the song in the season, or ever for `-1`. [missions.md](missions.md#world-records) has the order.
- The window drops rows whose `updatedAt` is not in the season.
- **The window stops at a card in `cards` that the player's game does not know.** So cards appear in a ranking a day after they were published.

```json
[
  {
    "objectID": 1,
    "specialUserCode": 0,
    "nickname": "PLAYER",
    "profileImage": null,
    "leaderCard": null,
    "cards": [],
    "highscore": 1234567,
    "updatedAt": 1766534400000
  }
]
```

### Which songs show

- **Hidden** if `isHidden` is true, `displayStartAt` is in the future, or the song's group is outside its display dates.
- **Locked** if `isLocked` is true and the player has no star on it, or if `priorMusic` names a song the player has not cleared. `isForceUnlock` in the player's record overrides `isLocked`.
- All 97 original songs have both flags false and no `priorMusic`, so all are playable. The admin panel can hide songs.

### Before the list loads

If the weekly league's `endAt` has passed, song select first calls `LeagueWeekly.takeLeagueGiftAll` `[uid, token]`. `[]` is a valid result.

## 2. Cards

### `CardInventory.getCardList`, params `[uid, token]`

Called once, at login. `result` is a bare array.

```json
{
  "code": 1000,
  "result": [
    {
      "objectID": 1,
      "cardID": 1001,
      "grade": 0,
      "level": 1,
      "energy": 10,
      "score": 10,
      "isEquip": true,
      "isLock": false,
      "isPrism": false
    }
  ],
  "invoke": []
}
```

| Key               | Type  | Values                                                                                                                    |
| ----------------- | ----- | ------------------------------------------------------------------------------------------------------------------------- |
| `objectID`        | long  | Unique for each card owned, and 1 or more: 0 means "no card" elsewhere                                                    |
| `cardID`          | int   | `code` in `cdd`. **An unknown code throws during login**                                                                  |
| `grade`           | int   | 0 C, 1 B, 2 A, 3 S, 4 R                                                                                                   |
| `level`           | short | 1 to 5, or 1 to 50 for R                                                                                                  |
| `energy`, `score` | short | Used as sent. `cbd` has the ranges, from 10 to 12 for C1 to 93 to 99 for S5. R1 has 100 and 101. See [cards.md](cards.md) |
| `isEquip`         | bool  | In the deck                                                                                                               |
| `isLock`          | bool  | Protected from selling                                                                                                    |
| `isPrism`         | bool  | True if `type` is 1 in `cdd`                                                                                              |

### Decks

- Each group has its own deck, with one slot per member. A song uses the deck of its `groupData`.
- A card fits only its own `groupID` and `artistID`. If two equipped cards share both, the client keeps the last one.
- An empty deck is allowed. The client shows each member's "empty" picture and sends 0 as the leader card.
- Cards missing from `CardBook.getList` make the client call `CardBook.regist` at login.

In every original group with songs, the first theme has the same code as the group. Its normal cards are numbered from that code, one per member, and the prism versions follow, such as 1012 to 1022:

| Group                       | Cards                        | Theme      |
| --------------------------- | ---------------------------- | ---------- |
| 1001 LOONA [+ +]            | 1001 to 1011                 | Hi High    |
| 2001 [x x]                  | 2001 to 2011                 | Butterfly  |
| 3001 [#]                    | 3001 to 3010                 | Number 1   |
| 4001 [12:00]                | 4001 to 4010                 | Fall Again |
| 5001 [&]                    | 5001 to 5011                 | PTT        |
| 6001 [Flip That]            | 6001 to 6011                 | Need U     |
| 7001, 8001 ... 17001 (solo) | 3 each, such as 7001 to 7003 |            |
| 18001, 19001, 23001         | 4 each                       |            |
| 20001, 21001, 22001         | 3 each                       |            |
| 24001 ARTMS                 | 24001 to 24005               | Blue Blood |

**New players start with the [+ +] deck**, one C1 card of each member, equipped (`players/SignUp.ts`). It plays the 10 songs of that group. There is room for 200 cards and what the player buys on top (`gcd` 4, sent as `maxCardInvenCount`).

### Equipping

| Call                         | Params                    |
| ---------------------------- | ------------------------- |
| `CardInventory.equip`        | `[uid, token, objectID]`  |
| `CardInventory.unequip`      | `[uid, token, objectID]`  |
| `CardInventory.multiEquip`   | `[uid, token, "[1,2,3]"]` |
| `CardInventory.multiUnequip` | `[uid, token, "[1,2,3]"]` |

The lists are JSON strings of `objectID`s. `result` can be null.

**`equip` does not mention the card it replaces.** The client unequips the old card itself, and so does the server: it clears any other equipped card with the same `groupID` and `artistID` (`cards/Cards.ts`).

## 3. Starting

After the player taps start:

1. The client checks that it has at least 1 headphone.
2. It downloads anything not cached: background, song and all three charts (`image`, `sound`, `seqEasy`, `seqNormal`, `seqHard`). It asks first, then offers a retry if a file fails.
3. It fetches the ranking JSON, opens the loading screen, then fetches it again.
4. It calls `Game.stageStart`.
5. It loads the small card pictures, then the song and chart from the cache. A missing card picture is skipped in normal play.

### `Game.stageStart`, params `[uid, token, musicCode, difficulty, noticeVersion, isADFree]`

`difficulty` is 0 easy, 1 normal, 2 hard.

```json
{
  "code": 1000,
  "result": {
    "musicID": 123,
    "challenge": null,
    "yearMonth": 202612,
    "startedAt": 1766534400000,
    "simpleNotice": [],
    "version": 0
  },
  "invoke": []
}
```

| Key                       | What the client does with it                                                                                             |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `musicID`                 | **Not a song code.** It is kept as the ID of the play and sent back in `stageComplete`. It must fit in 32 bits           |
| `yearMonth`               | Must be the current month in Korean time. Otherwise the new high score is stored as 0 on the client until the next login |
| `startedAt`               | Stored as the start time. 0 is accepted                                                                                  |
| `simpleNotice`, `version` | Scrolling notices. The list is applied only if `version` differs from `noticeVersion`. The server sends none             |
| `challenge`               | Not read here                                                                                                            |

- The server stores each start in the table `plays`, with the song, the difficulty and the equipped cards. The ID of that row is `musicID`.
- **Headphones:** on success the client takes 1 from its own count, unless `isADFree` is true. The reply carries no balance, so the server takes one as well.
- `isADFree` stands for watching an ad when no headphones are left. The server has all ads switched off (`game/LobbyCalls.ts`), ignores this parameter and always charges.
- There is no signature, and no check of the server time or a transaction ID.

### `Game.rehearsalStageStart`, params `[uid, token, musicCode, difficulty, noticeVersion]`

Same result. `yearMonth` and `startedAt` are ignored. The client takes 1 headphone here too, and so does the server.

**Players cannot start a rehearsal any more.** The client has the code for it, but every place that writes the setting (`GameControl.SelectedRehearsal`) switches it off.

### Other modes

| Mode             | Start                         | Finish                           |
| ---------------- | ----------------------------- | -------------------------------- |
| Superstar league | `StarLeague.dalcomStageStart` | `StarLeague.dalcomStageComplete` |
| Arena            | `Arena.stageStart`            | `Arena.stageComplete`            |

**Not built**, and not traced further. See [missions.md](missions.md#4-superstar-league-and-arena).

## 4. Finishing

### `Game.stageComplete`

Sent when the result screen opens, only for a cleared song. **There is no score hash or signature.**

| #        | Param                                                                              | Type   |
| -------- | ---------------------------------------------------------------------------------- | ------ |
| 0, 1     | `uid`, `token`                                                                     |        |
| 2        | ID of the play, from `musicID` in `stageStart`                                     | int    |
| 3        | Score                                                                              | int    |
| 4 to 7   | Miss, good, perfect, super perfect                                                 | short  |
| 8        | Highest combo                                                                      | short  |
| 9        | `objectID` of the leader card, 0 if none                                           | long   |
| 10       | Played as a challenge                                                              | bool   |
| 11       | Event items collected                                                              | int    |
| 12 to 14 | Mission good, perfect, super perfect                                               | short  |
| 15       | Score per card, a JSON string: `[{"o":1,"s":123456}]`. `o` is -1 for an empty slot | string |

The song and difficulty are not sent. The server reads params 0 to 11 and takes the rest from the stored play.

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
      { "tag": "clearReward", "item": 10, "quantity": 250, "context": [], "providableItemCode": 0 }
    ]
  },
  "invoke": []
}
```

| Key                | Notes                                                                                          |
| ------------------ | ---------------------------------------------------------------------------------------------- |
| `reward`           | **Must be an array. Null throws and the result screen hangs.** `[]` is safe and shows no popup |
| `firstClearReward` | Keep null. An object starts a card reward flow that needs another call                         |
| `transactionID`    | Only sent back by `Game.provideRewardAgain`, after watching an ad                              |
| `ticketCount`      | The new number of [event items](missions.md#collecting-events). Ignored below 1                |
| `challenge`        | Null leaves the current challenge alone                                                        |

The callback receives these as `(handle, challenge, transactionID, rewardList, count)`. `count` is the `quantity` of a reward whose tag contains `leagueGiftHeadPhone`, or 0.

**Rewards.** `item` 10 is free rhythm points. The client adds the quantity to its own balance when the player closes the popup. The result screen reads these tags:

- `clearReward`: the main reward.
- `burningTime`, `combackBonus` (spelled that way), `leagueBonus`, `anniversaryBonus`: extra rhythm points, shown inside the main popup.
- There is no player experience in this reply.
- **Only rhythm points work here** (**seen live**). The screen opens a popup for them and one for unlocked songs, and a balance only changes when its popup closes. Diamonds with the tag `clearReward` are ignored until the next login.
- A card reward also triggers `CardBook.regist`.

The server pays `clearReward` and, from league class 1 on, `leagueBonus`. The amount is the client's own formula, which it never shows. Whether the old server used it is **unconfirmed**:

```
points = ceil(score / 15000 + 165 + weight * bonus)
```

- `bonus` is 18 easy, 45 normal, 90 hard.
- `weight` is 0.5 if most notes were good, 1 if perfect, 2 if super perfect.
- The numbers are `gcd` 15401 to 15405 and 15002 to 15004. [shop.md](shop.md) has more about them, and about how a score is made.

Diamonds for songs are set in the admin panel. They wait in the mailbox, added up in one message. The first songs of a day pay them, and so does the first time with three stars on each song and difficulty.

### What the server checks

A result has to be possible (`findFault` in `songs/Songs.ts`, and `songs/scoring.ts`):

- At least 90% of the song's length has passed since the start.
- Miss, good, perfect and super perfect add up to no more notes than the chart has. Notes that are missing from the result count as missed.
- The score is not above what the equipped cards and the judgements allow. The limit is generous, because the client's bonuses are only known roughly.

**A result that fails is stored with the reason, and earns and counts for nothing.** The player sees a result screen without a reward. Refusing it would restart the game, which is too harsh if a check turns out to be wrong. The highest combo is not checked, because it keeps rising during holds.

A play that was finished before gets the same answer again and pays nothing, because the client repeats a request whose reply got lost. An unknown play, or someone else's, gets -1000.

### `Game.rehearsalStageComplete`

The first 15 params of `stageComplete`, without the card scores. The client moves on whatever the code. The server marks the rehearsal as finished, with the same reply and an empty `reward`. It counts for no star, record, mission or league.

### Failing or giving up

- **No game server call is made.** The headphone is already spent, and the server only sees a play that never completes.
- Restarting goes back to the loading screen, so it calls `stageStart` again and costs another headphone.
- After a game over, or when the player quits, the client also posts to `https://failedsong.dalcomsoft.net/add`. The patched game cannot reach that address, and the client ignores the result.

### Leaving the result screen

The client calls `LeagueWeekly.getRank` before it goes to the lobby, back to song select or into a retry. It must succeed and include the player, exactly as at login.

## 5. Making progress stick

The client updates its own copy of everything after a song and does not ask the server again until the next login. The server makes the same changes.

### `Game.getStageStatus`, params `[uid, token]`

One entry per song the player has cleared. This is where stars and high scores come from.

```json
{
  "code": 1000,
  "result": {
    "musicList": [
      {
        "musicID": 1001,
        "highscore": 1234567,
        "worldRecordHighscore": 1234567,
        "worldrecordUpdatedAt": 1766534400000,
        "easyScoreGrade": null,
        "normalScoreGrade": null,
        "hardScoreGrade": 7,
        "updatedAt": 1766534400000,
        "seasonCode": 7,
        "isForceUnlock": false,
        "easyAllPerfect": null,
        "normalAllPerfect": null,
        "hardAllPerfect": false
      }
    ],
    "challenge": null,
    "yearMonth": 202612
  },
  "invoke": []
}
```

- `highscore` is the best score **this month** in Korean time, over all difficulties, or 0.
- `worldRecordHighscore` is the best score in the current season, or 0, and `worldrecordUpdatedAt` when it was reached, or null. Without a season it is the best one ever.
- If `yearMonth` is not the current month, the client resets every `highscore` to 0. Stars stay.
- `worldrecordUpdatedAt` has a lower-case `r`.
- `seasonCode` is the current season, or -1 without one. The client ignores the score if it differs from its own.

**Stars**, from misses as a share of the notes. The best for each difficulty stays:

| Misses   | Stars | Easy | Normal | Hard |
| -------- | ----- | ---- | ------ | ---- |
| 0        | 3     | 2    | 5      | 8    |
| up to 5% | 2     | 1    | 4      | 7    |
| more     | 1     | 0    | 3      | 6    |

- The limits are `threeStarMaxMiss`, `twoStarMaxMiss` and `oneStarMaxMiss` in `msd`. All songs share the same values.
- The client divides by the chart's note count. The original `easyPatternCount`, `normalPatternCount` and `hardPatternCount` in `msd` are wrong for 21 charts, mostly of songs the fan build added, so `sslo build tables` counts them again.
- The `AllPerfect` flags mean every note was super perfect. The client leaves out notes without a judgement, and the server does not.

### Balances in `Account.login`

| Event                                | Change                                                                                   |
| ------------------------------------ | ---------------------------------------------------------------------------------------- |
| `stageStart` succeeds                | 1 headphone less. Paid ones (`headphone`) go first, then `freeHeadphone`                 |
| Starting with exactly 20 headphones  | `lastHeadphoneCharge` becomes now                                                        |
| Every 20 minutes below 20 headphones | 1 more `freeHeadphone`, and `lastHeadphoneCharge` moves on by 20 minutes                 |
| Rewards                              | The quantities are added to `freeRhythmPoint`                                            |
| A cleared song                       | `leaderCard` becomes the card in param 9, as `{"c":cardID,"g":grade,"l":level}`, or null |

The 20 headphones and 20 minutes are `gcd` 6 and 3. The client also adds the recharge itself at login. The server adds what is due at each login and start, and moves `lastHeadphoneCharge` with it, so nothing is added twice (`economy/headphones.ts`). It keeps all balances as free ones.

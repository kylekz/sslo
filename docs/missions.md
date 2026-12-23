# Missions, attendance, league, records

What a server must implement for missions, attendance, the weekly league, records and profile statistics in 3.12.4.
Everything is read from `libil2cpp.so`, the tables and the in-game texts unless marked:

- **Unconfirmed**: inferred, not read.
- **Default**: the original behaviour is unknown. This is a proposal, with its reason.

Read [boot-flow.md](boot-flow.md) (response rules) and [song-loop.md](song-loop.md) (`stageComplete`, records) first. Cards, packs and the reward object are in [cards.md](cards.md). Shop items, currencies and the mailbox are in `shop.md`.
`uid` and `token` are the first two parameters of every call.

## Shared rules

### Clock

All periods are in Korean time (KST, UTC+9). The device's own time zone is never used.

| Period                                                    | Starts at        |
| --------------------------------------------------------- | ---------------- |
| Daily missions                                            | 02:00 every day  |
| Weekly missions, weekly league, weekly statistics         | Monday 02:00     |
| Attendance day, playtime day                              | 00:00            |
| Monthly high scores, monthly statistics, attendance month | 00:00 on the 1st |

From 00:00 to 01:59 KST a player is in a new attendance day, but still in the old mission day. On a Monday they are also still in the old league week.

### Error codes

Some codes are passed to the call itself, with no popup. **If the call ignores failures, the screen hangs.** [cards.md](cards.md) has the complete list, called "listed codes" below. Of those, this document uses -11001 to -11003 (league), -12008 to -12010 (attendance), -13000 to -13003 (missions) and -15001 (star pass).

Every other negative code, such as -1000, shows a popup and restarts the game.

Use -1000 to refuse a request that only a modified client would send.

### Reward objects

Rewards are `RecentProvide` objects. The tables use a different code for the same item, so the server must translate:

| Table code (`item`, `itemType`) | Item                       | `item` in the reply                             |
| ------------------------------- | -------------------------- | ----------------------------------------------- |
| 1 / 2                           | Diamonds, paid / free      | 4 / 9                                           |
| 3 / 4                           | Rhythm points, paid / free | 5 / 10                                          |
| 5 / 6                           | Headphones, paid / free    | 6 / 11                                          |
| 8                               | Card pack                  | 0, with the cards in `context`                  |
| 11, 12, 13                      | One B, A or S grade card   | 2, with the card in `context` (**unconfirmed**) |

- The tables only use codes 2, 4 and 6, so currency rewards are always the free kind.
- The client adds currency to its own balance when the reward popup closes, and cards at once. The server must save the same change before it replies.
- Which cards a pack or a grade can give is in [cards.md](cards.md), as is what to do when the inventory is full.

## 1. Missions

### What is active today

| Kind                                | Table               | Active                                   |
| ----------------------------------- | ------------------- | ---------------------------------------- |
| Daily (category 0)                  | `mss`, `type` 0     | yes, 6 missions                          |
| Weekly (category 1)                 | `mss`, `type` 1     | yes, 6 missions                          |
| Event (2)                           | `emd` with `emt`    | no, the last one ended in August 2024    |
| Star pass (3, 4)                    | `pms` with `sps`    | no, the last pass ended in November 2023 |
| New player, returning player (5, 6) | `emt` types 4 and 5 | no rows exist                            |
| Song content (7)                    | `mct`, `mc`         | no, both tables are empty                |

There are no one-off missions.

| Code | Mission                | Goal | Reward         | Advances when                                            |
| ---- | ---------------------- | ---- | -------------- | -------------------------------------------------------- |
| 0    | Watch an advertisement | 1    | 2000 RP        | An ad reward is granted (`Promotion.provideAdminReward`) |
| 1    | Daily Song Play I      | 1    | 3 headphones   | A song of today's group is cleared                       |
| 2    | Daily Song Play II     | 1    | 1000 RP        | Today's song is cleared, see below                       |
| 3    | Daily Card Power Up    | 1    | 1500 RP        | A power up is tried, successful or not                   |
| 4    | Daily Card Purchase    | 1    | 1 B grade card | Cards are bought in the shop                             |
| 5    | Daily Mission Clear    | 4    | 1 A grade card | Another daily mission is completed                       |
| 10   | Watch an advertisement | 7    | 1 A grade card | As 0                                                     |
| 11   | Weekly Song Play       | 20   | 5000 RP        | Any song is cleared, any difficulty                      |
| 12   | Weekly Card Power Up   | 7    | 10000 RP       | As 3                                                     |
| 13   | Weekly Card Purchase   | 7    | 1 A grade card | As 4                                                     |
| 14   | Daily Mission Clear    | 5    | 1 S grade card | Mission 5 is completed                                   |
| 15   | Weekly Mission Clear   | 4    | 50 diamonds    | Another weekly mission is completed                      |

- Ads are blocked in the patched game. Missions 5 and 15 can still be finished, but need all four of the others.
- The Korean text counts purchases in cards, so a pack of 10 counts as 10 (**unconfirmed**).
- **Default:** "completed" means the goal is reached, not that the reward was claimed. Missions 5 and 15 do not count themselves.
- **Default:** rehearsals do not count as clears, because they save no record.

### Two faults in the tables

- **The daily rows point at the wrong conditions.** `mss.conditionCode` for codes 0 to 5 is 210, 200, 256, 320, 210, 210, which are event conditions. The titles and links fit 108, 106, 107, 102, 103 and 105. With the current values, mission 1 reads "Clear any song by 1" and its Go link still holds a raw `{0}`. Fix this in `build_assets.py`. Whether the original had this fault is unknown.
- **Popup 6058 has no text.** It is what the client opens for code -13002. Its texts, 200200001 and 200200002, are missing from `lcd`.

### Today's group and song

- Missions 1 and 2 have a `{0}` that the client fills from the server's `conditionScript`. This only works after the table fix.
- Mission 1 needs `{"group":1001}`. The Go button opens that group.
- Mission 2 needs `{"music":1001}`. The text only names the song's group, but the Go button opens the song.
- Both codes must exist in `grd` and `msd`. If `music` is missing, the mission popup breaks.
- How the original chose them is unknown. **Default:** pick from the KST mission date, the same for everyone. For mission 2, accept any song of the shown group, because that is what the text says.

### `Mission.getMissionList`, params `[uid, token]`

Called at login, when the client passes the daily end time in the lobby, and after code -13002. The result is a bare array. `[]` is valid.

```json
{
  "code": 1000,
  "result": [
    {
      "code": 1,
      "category": 0,
      "status": 0,
      "progress": 0,
      "progressId": 101,
      "createdAt": 1798070400000,
      "conditionScript": { "group": 1001 }
    },
    {
      "code": 2,
      "category": 0,
      "status": 1,
      "progress": 1,
      "progressId": 102,
      "createdAt": 1798070400000,
      "conditionScript": { "music": 1001 }
    },
    {
      "code": 11,
      "category": 1,
      "status": 0,
      "progress": 3,
      "progressId": 103,
      "createdAt": 1798070400000,
      "conditionScript": null
    }
  ],
  "invoke": []
}
```

| Key                                                            | Type           | Meaning                                                         |
| -------------------------------------------------------------- | -------------- | --------------------------------------------------------------- |
| `code`                                                         | short          | Row in `mss`. **An unknown code stops the login**               |
| `category`                                                     | int            | 0 daily, 1 weekly. Above 3 stops the login                      |
| `status`                                                       | int            | 0 in progress, 1 reward ready, 2 claimed, 3 locked              |
| `progress`                                                     | int            | Shown as `progress / value`. Cap it at the goal                 |
| `progressId`                                                   | int            | Unique for each player, mission and period. Must fit in 32 bits |
| `conditionScript`                                              | object or null | **Not a string**, unlike in the table. Values must be integers  |
| `eventCode`, `groupCode`, `startedAt`, `endedAt`, `starPassID` | numbers        | Only for events and passes. Leave them out, but never send null |

Always send all 12 missions. The client shows only what it receives, and has no list of its own.

Any code other than 1000 fails the login. In the lobby, a listed code makes the client ask again at once, over and over, until it succeeds.

### `updateMissionProgress` push

**The client never works out progress itself.** After any call that advances a mission, add this to the same reply:

```json
{
  "method": "updateMissionProgress",
  "params": [
    { "code": 11, "category": 1, "status": 0, "progress": 4, "progressId": 103 },
    { "code": 1, "category": 0, "status": 1, "progress": 1, "progressId": 101 }
  ]
}
```

- Each param is a full mission object. `conditionScript` can be left out here.
- The client finds the mission by `category` and `progressId` and replaces it. Unknown IDs are ignored.
- `status` 1 also shows a "mission cleared" notice and the red dot.

### `Mission.getMissionReward`, params `[uid, token, progressId]`

```json
{
  "code": 1000,
  "result": {
    "reward": [
      {
        "tag": "missionReward",
        "item": 10,
        "quantity": 5000,
        "context": [],
        "providableItemCode": 0
      }
    ]
  },
  "invoke": [
    {
      "method": "updateMissionProgress",
      "params": [{ "code": 11, "category": 1, "status": 2, "progress": 20, "progressId": 103 }]
    }
  ]
}
```

- **The push with `status` 2 is required.** The client does not mark the mission as claimed itself, so without it the button stays active.
- `reward` must be present. The tag is not checked.
- There is no "claim all" call. The client claims one mission at a time. Event and content missions use this same call.

| Code                   | Effect                                                                                               |
| ---------------------- | ---------------------------------------------------------------------------------------------------- |
| -13002                 | Opens popup 6058, then loads the list again. Use it for expired, unknown or already claimed missions |
| -13000, -13001, -13003 | Nothing visible, no hang                                                                             |

### Resets

- Create the daily set at 02:00 KST and the weekly set on Monday at 02:00 KST, with new `progressId`s. Creating them on first use works too.
- The original's handling of unclaimed rewards is unknown. **Default:** they expire, because the client can only show the current period.

### Condition scripts

`mdd.conditionScript` is a JSON string. All keys must match (AND), and `value` in the mission row is how often. The meanings below come from comparing each script with its mission text.

| Key            | Values            | Meaning                                                     |
| -------------- | ----------------- | ----------------------------------------------------------- |
| `play`         | 0, 1, 4           | No condition                                                |
| `group`        | group code        | Songs: `groupData` in `msd`. Cards: `groupID` in `cdd`      |
| `music`        | song code         | This song                                                   |
| `difficult`    | 1, 2              | Exactly this difficulty: 1 normal, 2 hard                   |
| `miss`         | 0                 | At most this many misses. 0 is described as "3 stars"       |
| `good`         | 0                 | At most this many goods                                     |
| `sperfect`     | 200               | At least this many super perfects                           |
| `score`        | 800000 to 3300000 | At least this score                                         |
| `artist`       | artist code       | `artistID` in `cdd`                                         |
| `theme`        | theme code        | `theme` in `cdd`                                            |
| `grade`        | 1 to 4            | At least this grade: B, A, S, R                             |
| `cardtype`     | 0, 2              | 0 any card, 2 only prism cards                              |
| `upgradeout`   | 0, 1              | 1 leaves out cards made by a grade up                       |
| `unduplicate`  | 1                 | Counts each card code once                                  |
| `success`      | 0, 1              | Power ups: 0 counts every attempt, 1 only successes         |
| `missiongroup` | 1 to 6            | All missions in this `groupCode` of the same event are done |

A null script means no condition. For type 5004 it means every other mission of the event.

| Type                               | Advances on                                                        |
| ---------------------------------- | ------------------------------------------------------------------ |
| 0, 1, 6, 7, 1000, 5001, 6000, 7001 | A cleared song                                                     |
| 2, 1001, 5003, 6003, 7003          | A card power up                                                    |
| 3, 1002                            | A card purchase                                                    |
| 4, 1003, 5000                      | A superstar league play                                            |
| 5, 1005                            | A completed daily mission or daily set                             |
| 8, 1004                            | An ad reward. 8 has no name in the client                          |
| 1006, 5004                         | Completed missions of the same set                                 |
| 5002, 6001                         | A card obtained                                                    |
| 6002                               | Attendance. The client's own names for 6001 to 6003 are off by one |

Three rows contradict their text, so the text should win:

- `mss` codes 3 and 12 say "try", while their scripts say `success: 1`.
- Script 107 has `miss: 0`, while the mission says any difficulty and no more.
- Some type 6001 rows use `success` instead of `upgradeout`.

### Closed kinds

| Call                                                      | Reply                                                              |
| --------------------------------------------------------- | ------------------------------------------------------------------ |
| `Mission.getEventMissionList` `[uid, token]`              | `[]`                                                               |
| `Mission.getContentMissionList` `[uid, token, "[codes]"]` | `[]`. Not called while `mct` is empty                              |
| `StarPass.getMissionList`                                 | Not called while there is no pass (`getPassStatus` returns -15001) |

To reopen an event, its `emt` dates must be moved, and the list must contain its missions as category 2 with `eventCode` and `groupCode`. The event code of every row must exist in `emt`.

## 2. Attendance

### Order in the lobby

These run one after another when the lobby opens. A call marked "must succeed" leaves the lobby stuck if it fails with a listed code.

| #   | Call                                                                                               | Must succeed              |
| --- | -------------------------------------------------------------------------------------------------- | ------------------------- |
| 1   | `Promotion.getAdminInfo`                                                                           | no                        |
| 2   | `LeagueWeekly.takeLeagueGiftAll`, after a song, or after a login unless a league reward is waiting | yes                       |
| 3   | Lobby tutorial, `PostBox.getMessageList`                                                           | no                        |
| 4   | `LeagueWeekly.getReward`, then `getRank`, only once the league has ended                           | see section 3             |
| 5   | `StarLeague.getRank`, only when the days left have changed                                         | yes                       |
| 6   | `Attendance.getNewAndComebackAttendanceInfo`                                                       | yes                       |
| 7   | `Attendance.checkEventAttendanceInfo`                                                              | yes                       |
| 8   | `Attendance.getAttendanceInfo`, once per KST day                                                   | failure restarts the game |
| 9   | `Store.getMembership`, only after step 8 ran                                                       | no                        |
| 10  | `Attendance.comebackAttendanceGetAndTake`, only after a push                                       | no                        |

### `Attendance.getAttendanceInfo`, params `[uid, token]`

```json
{
  "code": 1000,
  "result": {
    "day1": true,
    "day2": true,
    "day3": false,
    "day4": false,
    "day5": false,
    "day6": false,
    "day7": false,
    "day8": false,
    "day9": false,
    "day10": false,
    "day11": false,
    "day12": false,
    "day13": false,
    "day14": false,
    "day15": false,
    "day16": false,
    "day17": false,
    "day18": false,
    "day19": false,
    "day20": false,
    "day21": false,
    "day22": false,
    "day23": false,
    "day24": false,
    "day25": false,
    "day26": false,
    "day27": false,
    "day28": false,
    "day29": false,
    "day30": false,
    "day31": false,
    "consecutiveCount": 2,
    "replenishmentCount": 0
  },
  "invoke": []
}
```

- The days are those of the current KST month. Missing keys count as false.
- If today is already true, the client skips the popup.
- `replenishmentCount` is never read, and there is no call to buy missed days back. Send 0.

### `Attendance.checkAttendance`, params `[uid, token]`

Sent when the player taps today. The result is a bare array. The client then calls `getAttendanceInfo` again, so today must be true by then.

```json
{
  "code": 1000,
  "result": [
    {
      "tag": "attendanceReward",
      "item": 10,
      "quantity": 5000,
      "context": [],
      "providableItemCode": 0
    },
    {
      "tag": "attendanceConsecutiveReward",
      "item": 10,
      "quantity": 5000,
      "context": [],
      "providableItemCode": 0
    }
  ],
  "invoke": []
}
```

**The tags are compared exactly.** Rewards with any other tag are neither shown nor added:

- `attendanceReward`: today's rewards.
- `attendanceConsecutiveReward`: a streak bonus, only on the day it is reached. Send one object at most.

| Code               | Effect                                                                   |
| ------------------ | ------------------------------------------------------------------------ |
| -12009             | "You have already received the attendance reward", then the popup closes |
| other listed codes | Error popup, then restart                                                |

### Daily rewards (`add`)

Find the row by `years`, `months`, `days`. Columns 1 to 8 are independent rewards: skip the ones where `icon` is null. **Grant every filled column.** `headerIconType` only picks the calendar picture: 3 gift box, 4 birthday.

| `iconType`, `icon` | Quantity | Reward                                | `item`              |
| ------------------ | -------- | ------------------------------------- | ------------------- |
| 0, 201             | 5000     | Free rhythm points                    | 10                  |
| 0, 202             | 10       | Free diamonds                         | 9                   |
| 1, 205             | 1        | One A grade card                      | 2 (**unconfirmed**) |
| 1, 206             | 1        | One S grade card, only in `acd`       | 2 (**unconfirmed**) |
| 2, 209             | 5        | One card pack of 5                    | 0                   |
| 2, 213             | 5        | One premium pack of 5                 | 29                  |
| 2, 214             | 10       | One premium pack of 10, only in `acd` | 30                  |
| 2, 217             | 1        | One prism pack of 1                   | 64                  |

For packs, the quantity is the number of cards, not of packs. The meaning of each icon comes from its image name.

- The real tables end in 2024. `build_assets.py` repeats 2024 until the end of 2030, because the lobby crashes on a day without a row.
- **Birthdays** are ordinary rows with an extra prism pack in column 1. There are 11 a year, one for each member. No other server rule is needed. `birthdayName` holds artist codes for the message.

### Streak bonuses (`acd`)

Each month has five rows:

| `consecutive` | 5       | 10             | 16       | 22             | 28                   |
| ------------- | ------- | -------------- | -------- | -------------- | -------------------- |
| Reward        | 5000 RP | 1 A grade card | 10000 RP | 1 S grade card | 1 premium pack of 10 |

- The client marks a row as reached when `consecutiveCount >= consecutive`, using only the rows of the current month. The bar is full at 28.
- `consecutiveCount` must therefore start again each month, or players past day 28 would never get a bonus again.
- Whether a missed day also resets it is **not readable** from the client.
- **Default:** count unbroken KST days, restarting at 1 after a missed day and on the 1st. This follows the names `consecutive` and `consecutiveCount`. Pay each row at most once a month, or two short streaks would pay twice.
- A gentler choice is to count all days attended this month. The client works the same either way.

### New player, returning player and event attendance

All schedules in `amt` except playtime have ended, so these lists are empty.

| Call                                         | Params                         | Reply                          |
| -------------------------------------------- | ------------------------------ | ------------------------------ |
| `Attendance.getNewAndComebackAttendanceInfo` | `[uid, token, userType, "[]"]` | `[]`                           |
| `Attendance.checkEventAttendanceInfo`        | `[uid, token, "[]"]`           | code 1000, `result` is ignored |

The last parameter is a JSON string with the open attendance groups. `userType` is the value from `Account.login`: 0 none, 1 new player, 2 returning player.

To reopen one, change the end date in `amt` (`build_assets.py`). The welcome gifts (row 3, group 2) give 7 rewards within 14 days of creating the account:

- `getNewAndComebackAttendanceInfo` then returns one object for each group: `{"comebackAttendanceID":0,"isTakeReward1":false, ... "isTakeReward30":false,"consecutiveCount":1,"endAt":1799280000000,"attendanceToken":0}`.
- `consecutiveCount` is the number of days attended, at least 1. All rewards up to that day can be claimed.
- Claims use `Attendance.newAndComebackAttendance` `[uid, token, type, group, day]`, where `day` starts at 1. The reply is an array of rewards, tagged `newAndComebackAttendance-new`, `-comeback` or `-event`. Code -12009 means already claimed, -12010 means it has ended.
- Event schedules (type 0) are opened with `Attendance.getEventAttendanceInfo` `[uid, token, type, group]`, which returns one such object.

**Returning players** have an older system that needs no schedule:

- Push `{"method":"comebackAttendanceAvailable","params":[]}` at login. The lobby then calls `Attendance.comebackAttendanceGetAndTake` `[uid, token]`, which claims the day's gift by itself.
- `take` must not be empty, and its first tag must end in `-` and the day number.
- The seven gifts are in `cad`, code 0. The example is day 2. How long a player had to be away is unknown.
- **Default:** never push it. The lobby then skips the call.

```json
{
  "code": 1000,
  "result": {
    "status": {
      "comebackAttendanceID": 0,
      "isTakeReward1": true,
      "isTakeReward2": true,
      "isTakeReward3": false,
      "isTakeReward4": false,
      "isTakeReward5": false,
      "isTakeReward6": false,
      "isTakeReward7": false,
      "endAt": 1798675200000
    },
    "take": [
      { "tag": "comeback-2", "item": 9, "quantity": 50, "context": [], "providableItemCode": 0 }
    ]
  },
  "invoke": []
}
```

### Playtime rewards (`pta`)

This one is active until 2099. The client counts the minutes the game is open and resets them at midnight KST.

| Reward  | 1        | 2       | 3         | 4       | 5        | 6       |
| ------- | -------- | ------- | --------- | ------- | -------- | ------- |
| Minutes | 5        | 10      | 20        | 30      | 40       | 60      |
| Gift    | 1 C card | 1000 RP | 2 C cards | 2000 RP | 1 B card | 3000 RP |

**`Attendance.getPlayTimeAttendanceInfo`**, params `[uid, token, 1]`, when the popup opens:

```json
{
  "code": 1000,
  "result": {
    "isTakeReward1": false,
    "isTakeReward2": false,
    "isTakeReward3": false,
    "isTakeReward4": false,
    "isTakeReward5": false,
    "isTakeReward6": false,
    "createdAt": 1798070400000
  },
  "invoke": []
}
```

`createdAt` must be on the current KST day. Otherwise the client asks again after 2 seconds, twice, and then opens the popup as out of sync.

**`Attendance.playtimeAttendance`**, params `[uid, token, 1, number]` with `number` 1 to 6. The reply is an array of rewards, with any tag:

```json
{
  "code": 1000,
  "result": [
    {
      "tag": "playtimeReward",
      "item": 10,
      "quantity": 1000,
      "context": [],
      "providableItemCode": 0
    }
  ],
  "invoke": []
}
```

Code -7010 shows the "inventory full" popup. Other listed codes just show the popup again.

**`Account.savePlayTime`**, params `[uid, token, number, 2]`, is sent when the player reaches the highest reward not yet claimed. The reply is ignored.

`Account.login` returns the same two values as `playTimeTakeable` and `playTimeStatus`:

- With status 2, the client raises its counter to at least that reward's minutes. This is how a second device or a reinstall catches up.
- Send the highest number saved today, or 0 and 0 on a new KST day.

## 3. Weekly league

In-game help: "20 players compete with the score sum of the highest song clear score per up to 5 groups each. The League ends at every 2 AM KST on Mondays. Top 5 players get promoted, whereas the lowest 5 players get demoted."

### Rules

- **Group size:** 20 at most (`gcd` 17). The client's list has exactly 20 places, so never send more rows.
- **Score:** take the player's best cleared score in each song group (`groupData`) this week. The five best groups count. `score1` to `score5` are these scores, and the total is their sum.
- **Order:** higher total, then the earlier `updatedAt`, then the **higher** `objectID`. The client sorts again with this order, so the server must use the same.
- `updatedAt` is taken to be when the total last went up (**unconfirmed**).

| Class   | Name              | Promoted | Demoted                     | Song RP bonus |
| ------- | ----------------- | -------- | --------------------------- | ------------- |
| 0, 1, 2 | Bronze I, II, III | top 5    | class 0 nobody, else last 5 | 0, 10, 20%    |
| 3, 4, 5 | Silver I, II, III | top 5    | last 5                      | 30, 40, 50%   |
| 6, 7    | Gold I, II        | top 5    | last 5                      | 60, 70%       |
| 8       | Gold III          | nobody   | last 5                      | 80%           |

What the client shows as the coming change, with ranks counted from 0:

```
up      if rank < promote and score > 0
down    if degrade > 0 and (score == 0 or rank >= 20 - degrade)
same    otherwise
```

So **a player with no score is always demoted**, and "last 5" means places 16 to 20, not the last five real players. The server's result must match this.

- New players start in class 0 (**unconfirmed**, it is the only class without demotion).
- The RP bonus is shown as "Weekly Play RP Bonus". It is sent by `stageComplete` as a reward tagged `leagueBonus`. **Default:** `clearReward * (rate - 1)`, rounded down.

### Few players and NPCs

**The client fills empty places itself**, so the original game worked with small groups too:

- After every `getRank` and `getReward`, it adds NPCs until there are 20 rows. Names and pictures come from `npd` ("Dalcom 01" to "Dalcom 50").
- Each NPC gets a random score between 95% and 100% of the row above it. An NPC can never beat a real player. If the last real player has 0, all NPCs have 0.
- NPC names stay the same until the next league reward, but their scores change on every refresh. They cannot be tapped.

The server only sends real players and never mentions NPCs. With fewer than 6 players in a group, everyone who scored is promoted, and Gold III is reached after 8 active weeks.

**Default for grouping:** put a player into the fullest open group of their class when they first call `getRank` in a week. Open a new group when all have 20. This keeps the few real players together.

If progress is too easy, the server can add its own bots as rows with `objectID` -1, which the client also treats as untappable. That is a design choice, not original behaviour.

### `LeagueWeekly.getRank`, params `[uid, token]`

Called at login, after every song and after a league reward. The smallest valid reply is in [boot-flow.md](boot-flow.md). A typical one:

```json
{
  "code": 1000,
  "result": {
    "leagueClass": 0,
    "lastWeekAverage": [2500000, 0, 0, 0, 0, 0, 0, 0, 0],
    "endAt": 1798390800000,
    "ranking": [
      {
        "objectID": 1,
        "specialUserCode": 0,
        "nickname": "PLAYER",
        "profileImage": null,
        "level": 0,
        "leaderCard": { "c": 1001, "g": 0, "l": 1 },
        "updatedAt": 1798070400000,
        "music1ID": 1001,
        "score1": 1500000,
        "music2ID": 2001,
        "score2": 1200000,
        "music3ID": -1,
        "score3": 0,
        "music4ID": -1,
        "score4": 0,
        "music5ID": -1,
        "score5": 0,
        "isArenaMember": false
      },
      {
        "objectID": 2,
        "specialUserCode": 0,
        "nickname": "OTHER",
        "profileImage": null,
        "level": 0,
        "leaderCard": null,
        "updatedAt": 1798070300000,
        "music1ID": 1002,
        "score1": 900000,
        "music2ID": -1,
        "score2": 0,
        "music3ID": -1,
        "score3": 0,
        "music4ID": -1,
        "score4": 0,
        "music5ID": -1,
        "score5": 0,
        "isArenaMember": false
      }
    ]
  },
  "invoke": []
}
```

- The player's own row is required, with the same `objectID` and `nickname` as in the login.
- **Send -1 for a song that is missing.** With 0, the league screen does not open, because the client looks for the cover of song 0. Seen live.
- **The client copies `leaderCard` from this row into the player.** Send the current leader card, or it disappears.
- `lastWeekAverage` is indexed by class and shown as "Average League Score". Send 9 numbers, 0 if unknown.
- Failure at login fails the login. After a song or a reward, it hangs.

### Ending a week

**`getRank` must keep returning the old league until its reward is claimed.** The client only asks for the reward if the `endAt` it received has passed. If the server moves on by itself, the reward is never shown.

1. Monday 02:00 KST: freeze every group. Scores from songs finished later belong to the new week.
2. The player logs in. `getRank` returns the frozen league, with `endAt` in the past.
3. The lobby calls `getReward`. The server grants the reward and changes the class, once.
4. The client calls `getRank` again. Now the server returns the new league.

If the player missed several weeks, only the last league they were in needs a reward.
The client also calls `getRank` after a song that ends past 02:00. Return the frozen league there too, and count that song for the new week.

### `LeagueWeekly.getReward`, params `[uid, token]`

```json
{
  "code": 1000,
  "result": {
    "leagueClass": 0,
    "updateClass": 1,
    "jumpedClass": 1,
    "reward": [
      { "tag": "leagueReward", "item": 9, "quantity": 10, "context": [], "providableItemCode": 0 }
    ],
    "rankInfo": [
      {
        "objectID": 1,
        "nickname": "PLAYER",
        "specialUserCode": 0,
        "userType": 0,
        "profileImage": null,
        "leaderCard": null,
        "updateAt": 1798070400000,
        "totalScore": 2700000
      }
    ]
  },
  "invoke": []
}
```

- The list is called `rankInfo` and its time `updateAt`. Neither matches the C# name. The player must be in it.
- `updateClass` is the new class. The client shows a promotion or demotion screen if it differs from `leagueClass`.

| Code               | Effect                                                                     |
| ------------------ | -------------------------------------------------------------------------- |
| -11002             | No popup, goes straight to `getRank`. Use it when there is nothing to give |
| -11001             | "Reward is not available until the league ends", then `getRank`            |
| -11003             | "You have already claimed the league reward", then `getRank`               |
| other listed codes | Hang                                                                       |

After -11002 and -11003, `getRank` must return a league that has not ended.

**Default for a score of 0:** demote and answer -11002, because an empty reward popup was not tested.

### Rewards (`lwr`)

`grade` is the rank counted from 0. The reward screen shows the first row that matches class and rank, and ignores the dates. It therefore shows this for every player:

| Class | 1st to 5th, diamonds | 6th, RP | Less for each place | 16th to 20th |
| ----- | -------------------- | ------- | ------------------- | ------------ |
| 0     | 10, 8, 6, 4, 2       | 1500    | 100                 | 500          |
| 1     | 12, 10, 8, 6, 4      | 2000    | 100                 | 1000         |
| 2     | 14, 12, 10, 8, 6     | 2500    | 100                 | 1500         |
| 3     | 20, 18, 15, 11, 6    | 3000    | 100                 | 2000         |
| 4     | 22, 20, 17, 13, 8    | 3500    | 100                 | 2500         |
| 5     | 24, 22, 19, 15, 10   | 4000    | 100                 | 3000         |
| 6     | 30, 28, 25, 21, 16   | 6000    | 200                 | 4000         |
| 7     | 32, 30, 27, 23, 18   | 6500    | 200                 | 4500         |
| 8     | 34, 32, 29, 25, 20   | 7000    | 200                 | 5000         |

- Places 4 to 20 come from rows dated 2017, which look like an old event. The undated rows only cover places 1 to 3, plus one row with `grade` -1: 1000, 2000, 4000, 5000, 6000, 7000, 8000, 9000, 10000 RP by class. The 5000 row is filed under class 4, which looks like a mistake for class 3.
- `grade` -1 may mean "everyone else". The client never shows it, so what was really paid is unknown.
- **Default:** pay what the screen shows and ignore the -1 rows.

### Jump up

Offered after the ranking screen if `jumpedClass` is higher than `updateClass`. It costs one jump up ticket (see `shop.md`).

`LeagueWeekly.jumpUp`, params `[uid, token]`:

```json
{ "code": 1000, "result": null, "invoke": [] }
```

- On success, the client removes 1 ticket and shows `jumpedClass` as the new class. The server must do the same.
- **A listed error code hangs.** Refuse with -1000.
- The ticket's text says it needs all of: a finished week, no demotion, and an average score above that of the league two tiers higher.
- **Default:** keep `jumpedClass` equal to `updateClass`, so it is never offered. With few players the averages mean nothing. If enabled, compare the player's total with `lastWeekAverage`, only for classes with at least 5 scoring players.

### `LeagueWeekly.takeLeagueGiftAll`, params `[uid, token]`

```json
{ "code": 1000, "result": [{ "senderID": 2, "quantity": 1, "provideItem": 11 }], "invoke": [] }
```

- The client adds **one headphone for each entry**, whatever `quantity` says, and shows who sent it.
- A matching reward exists in `stageComplete`: a tag containing `leagueGiftHeadPhone` opens "You have moved up in the Weekly League" with its quantity.
- It looks like overtaking someone gave both players headphones. The amounts are unknown.
- **Default:** always reply `[]` and do not send the tag.

## 4. Superstar league and arena

### Superstar league: closed, but must answer

Nothing in the normal menus opens it any more. The only way in is the link `ss://superstar`, so do not put that into news or messages. No code opens it from the lobby (**unconfirmed** for buttons hidden in the layouts).

`StarLeague.getRank` `[uid, token]` is still called at login and in the lobby, and must succeed:

```json
{
  "code": 1000,
  "result": {
    "yearWeek": 202652,
    "curDay": 4,
    "rank": -1,
    "totalScore": 0,
    "rate": 0,
    "isReceived": false,
    "rankList": []
  },
  "invoke": []
}
```

- These are the values of a sample reply built into the client. `curDay` is 1 for Monday.
- **`isReceived` true means "a reward is waiting"** and makes the lobby call `StarLeague.getDalcomStageReword` (spelled that way). Always send false.

The tables would support reopening it: `slr` has the rewards and `cmm` the rules (3 free plays a day, 3 headphones each, 20% and 30% extra score on days 6 and 7). Fees for replaying past days are missing. The other calls are `getWeekPlayMusic`, `changeMusic` `[uid, token, day]`, `dalcomStageStart` `[uid, token, day, difficulty, noticeVersion]` and `dalcomStageComplete`.

### Arena: removed

- The lobby skips all arena steps, the login step answers itself without a call, and the tables do not exist.
- No `Arena` call can happen in a normal game. Answer any with -1000.
- Always send `isArenaMember: false` and `"arenaInfo": null`.

## 5. Records

Formats are in [song-loop.md](song-loop.md). This section covers the rules around them.

### Monthly records

- `highscore` in `Game.getStageStatus` is the best score of the current KST month over all difficulties. Stars and all-perfect flags never reset.
- The client resets its own scores when the month changes, and shows how many songs have a monthly `highscore` of at least `myrecordQualifyingScore`. That is 3,000,000 for all 97 songs.
- `Game.getMyRecords` only uses `yearMonth` and `highscore`. The client offers the last 3 years, but none before 2022 or the year the account was created.

**Monthly reward (`mrc`).** The tiers were the same in every month:

| Songs reached | Pack            | Diamonds | RP    |
| ------------- | --------------- | -------- | ----- |
| 1 to 6        | card pack 10    | 20       | 2000  |
| 7 to 12       | premium pack 5  | 40       | 4000  |
| 13 to 18      | premium pack 10 | 80       | 8000  |
| 19 to 24      | premium pack 30 | 120      | 16000 |
| 25 or more    | premium pack 30 | 160      | 24000 |

- The table ends in April 2024, so the client shows no tiers today.
- There is no call to claim it, so it was sent by the server, probably to the mailbox (**unconfirmed**).
- **Default:** repeat April 2024 for later months in `build_assets.py`. On the 1st at 00:00 KST, mail each player the one tier that matches last month's count.

### World records

- A season needs a row in `wrc` that covers today. The six seasons ended in March 2024. Until one is added, the season is -1, "Pre-season".
- The ranking is a file: `<MusicRankServerUrl><season>/<song>/latest_first.json`. Off season, that is one endless ranking.
- Sort by higher score, then earlier `updatedAt`, then **lower** `objectID`, and send at most 100 rows. This tie-break is the opposite of the weekly league's.
- Off season, if the player is not in the file, the client adds them with their own `worldRecordHighscore`, as long as `seasonCode` is -1. So `worldRecordHighscore` must be the score the ranking uses: the best of all time.
- During a season, `seasonCode` in `getStageStatus` must be the current season, or the client ignores the value. `Game.getMyWorldRecords` is then used too.
- The texts say only scores above `worldrecordQualifyingScore` (3,500,000) are registered, and that places 1 to 100 get a reward by mail after the season. The table says 30 diamonds.
- **Default:** stay off season and list everyone, whatever their score. With few players, a minimum would leave most rankings empty.

## 6. Profile

**There is no player level or experience** in this version. `level` in the league rows is never shown. Send 0.

### `Account.getMyInfo`, params `[uid, token, targetUid]`

```json
{
  "code": 1000,
  "result": {
    "uiColorTop": null,
    "uiColorBottom": null,
    "repCardInfo": { "cardObejctID": 1, "cardID": 1001, "cardGrade": 0, "cardLevel": 1 },
    "repThemeCode": null,
    "repThemeCardList": [],
    "repLobbyBgCode": null,
    "stateMsg": null
  },
  "invoke": []
}
```

`{}` is the smallest valid result. `cardObejctID` is spelled that way. The same call is used for other players.

`Account.changeMyInfo`, params `[uid, token, category, number, text]`, reply code 1000. The client updates its own copy:

| Category | Field                         | Value in                      |
| -------- | ----------------------------- | ----------------------------- |
| 0, 1     | `uiColorTop`, `uiColorBottom` | `text`                        |
| 2        | `repCardInfo`                 | `number`, a card's `objectID` |
| 3        | `repThemeCode`                | `number`                      |
| 4        | `repLobbyBgCode`              | `number`                      |
| 5        | `stateMsg`                    | `text`                        |

### `Account.getStatistics`, params `[uid, token, targetUid]`

`[]` is valid and shows zeros.

```json
{
  "code": 1000,
  "result": [
    {
      "category": 0,
      "type": 0,
      "target": "1001",
      "value": 1500000,
      "updatedAt": 1798070400000,
      "endAt": 1798390800000
    },
    {
      "category": 0,
      "type": 1,
      "target": "1001",
      "value": 12,
      "updatedAt": 1798070400000,
      "endAt": 1798390800000
    },
    {
      "category": 0,
      "type": 4,
      "target": "",
      "value": 34,
      "updatedAt": 1798070400000,
      "endAt": 1798729200000
    }
  ],
  "invoke": []
}
```

| `type` | Statistic                                | `target`     | `value`    | Resets  |
| ------ | ---------------------------------------- | ------------ | ---------- | ------- |
| 0      | Best score                               | song code    | score      | weekly  |
| 1      | Most played song                         | song code    | plays      | weekly  |
| 2      | Superstar: leader card of the best score | card as JSON | score      | weekly  |
| 3      | Songs cleared all super perfect          |              | count      | monthly |
| 4      | Plays                                    |              | count      | monthly |
| 5      | Songs at the monthly record score        |              | count      | monthly |
| 6      | Days attended                            |              | count      | monthly |
| 7      | Best card book                           |              | group code | never   |

- Send one entry for each type. `category` is not used.
- The card in type 2 is a JSON string: `{"objectID":1,"energy":10,"score":10,"level":1,"cardID":1001,"grade":0,"isEquip":true,"isLock":false,"isPrism":false}`.

`Account.setStatistics`, params `[uid, token, type, target, value]`, is sent by the client for types 0, 2 and 7 when it opens the profile and its own numbers differ. Always reply with code 1000. **Default:** compute types 0 to 6 on the server and ignore what was sent. Accept type 7 only if it is a real group code.

### `Game.getUserInfo`, params `[uid, token, targetUid]`

Opened by tapping a player in a ranking. Both keys must exist. `leagueInfo` is a league row with `leagueClass` added:

```json
{
  "code": 1000,
  "result": {
    "leagueInfo": {
      "leagueClass": 0,
      "objectID": 2,
      "specialUserCode": 0,
      "nickname": "OTHER",
      "profileImage": null,
      "level": 0,
      "leaderCard": null,
      "updatedAt": 1798070300000,
      "music1ID": 1002,
      "score1": 900000,
      "music2ID": -1,
      "score2": 0,
      "music3ID": -1,
      "score3": 0,
      "music4ID": -1,
      "score4": 0,
      "music5ID": -1,
      "score5": 0,
      "isArenaMember": false
    },
    "arenaInfo": null
  },
  "invoke": []
}
```

## 7. What the server must enforce

The client sends plain numbers with no signature, so nothing it says can be trusted. Do each check and its change in one database transaction.

**Everywhere**

- Identify the player by the session, never by the `uid` parameter alone.
- Decide day, week and month from the server's clock.
- Take reward amounts from the server's copy of the tables, never from the request.
- Make every claim a unique row, so two requests at once cannot both succeed: attendance (player, date), streak (player, month, row), playtime (player, date, number), mission (`progressId`), league (player, week).

**Songs**, because missions, league and records all depend on them

- A session belongs to one player, is used once, and holds the song, difficulty and week. Reject a finish without a start.
- The time between start and finish must be at least the song's length, and the headphone must have been paid at the start.
- Miss, good, perfect and super perfect must not be negative, and should add up to the chart's note count (**unconfirmed**, so log it before rejecting). The highest combo cannot be larger than that sum.
- The leader card must belong to the player and be equipped.
- Cap the score. An exact limit needs the score formula, which is not traced. **Default:** store the play but keep it out of rankings if it is above a configured limit. Keep all scores below 10,737,418, because the client's ranking sort overflows beyond that.
- Rehearsals and failed songs change nothing except headphones.

**Missions**

- Advance them only from server events, never from a client call.
- Claim only if the mission is the player's own, is in the current period and has status 1.

**Attendance and playtime**

- Only today can be claimed, and the client sends no date.
- `savePlayTime` is the client's claim, not proof. **Default:** allow reward `n` only if at least that many minutes have passed since the player's first request of the KST day.

**League**

- A player is in one group for each week. Work out scores from stored plays in the time window, not from values saved in the group.
- Grant the reward and change the class once, together. A second `getReward` gets -11003.
- `jumpUp` is allowed once, only after a `getReward` that offered it, and only with a ticket.

**Profile**

- `repCardInfo`, theme and background must be owned by the player. Limit and filter `stateMsg`, and check that colours are colour codes.

## Decisions needed

| #   | Question                                           | Default                               |
| --- | -------------------------------------------------- | ------------------------------------- |
| 1   | Does a missed day reset the attendance streak?     | Yes, and each bonus pays once a month |
| 2   | League rewards for places 4 to 20                  | What the reward screen shows          |
| 3   | Should small leagues be harder than the original?  | No, only the client's NPCs            |
| 4   | Jump up tickets                                    | Off                                   |
| 5   | Headphone gifts in the league                      | Off                                   |
| 6   | Monthly record rewards after April 2024            | Repeat the last tiers, by mail        |
| 7   | World record seasons                               | Off, one endless ranking              |
| 8   | Welcome gifts and returning player gifts           | Off                                   |
| 9   | Unclaimed mission rewards at reset                 | Expire                                |
| 10  | Today's group and song for missions 1 and 2        | From the date, the same for everyone  |
| 11  | Purchases for missions 4 and 13                    | Count cards, not packs                |
| 12  | Table fixes: mission conditions, popup 6058, `mrc` | Do all three in `build_assets.py`     |

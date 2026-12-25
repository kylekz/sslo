# Missions, attendance, league, records, events

How missions, attendance, the weekly league, records, profile statistics and events work in 3.12.4, and what our server does with them.
Facts about the game were read from `libil2cpp.so`, the tables and the in-game texts, unless marked:

- **Seen live**: the running game confirmed it.
- **Unconfirmed**: inferred, not read.

What our server does names the file, below `apps/server/src`. Read [boot-flow.md](boot-flow.md) for the response rules and [song-loop.md](song-loop.md) for songs and records first. Cards, packs, the reward object and all error codes are in [cards.md](cards.md). `uid` and `token` are the first two parameters of every call.

## Shared rules

### Clock

All periods are in Korean time (KST, UTC+9). The device's own time zone is never used. The server works them out in `KoreanTime.ts`.

| Period                                                    | Starts at        |
| --------------------------------------------------------- | ---------------- |
| Daily missions                                            | 02:00 every day  |
| Weekly missions, weekly league, weekly statistics         | Monday 02:00     |
| Attendance day, playtime day                              | 00:00            |
| Monthly high scores, monthly statistics, attendance month | 00:00 on the 1st |

From 00:00 to 01:59 KST a player is in a new attendance day, but still in the old mission day. On a Monday they are also still in the old league week.

### Error codes

Some codes are passed to the call itself, with no popup. **If the call ignores failures, the screen hangs.** [cards.md](cards.md) has the complete list, called "listed codes" below. Of those, this document uses -9008 (events), -11001 to -11003 (league), -12008 to -12010 (attendance), -13000 to -13003 (missions) and -15001 (star pass).

Every other negative code, such as -1000, shows a popup and restarts the game. The server refuses with -1000 what only a modified client would send.

### Reward objects

Rewards are `RecentProvide` objects. The tables use a different code for the same item, so the server translates them in `economy/originalPrizes.ts`:

| Table code (`item`, `itemType`) | Item                       | `item` in the reply                             |
| ------------------------------- | -------------------------- | ----------------------------------------------- |
| 1 / 2                           | Diamonds, paid / free      | 4 / 9                                           |
| 3 / 4                           | Rhythm points, paid / free | 5 / 10                                          |
| 5 / 6                           | Headphones, paid / free    | 6 / 11                                          |
| 8                               | Card pack                  | 0, with the cards in `context`                  |
| 11, 12, 13                      | One B, A or S grade card   | 2, with the card in `context` (**unconfirmed**) |

- The original daily and weekly missions and the league only use codes 2, 4, 6 and 11 to 13, so currency rewards are always the free kind. The server does not start if the league has a code that it does not know.
- Event missions have about 320 more codes, such as one for a B card of each limited theme. [cards.md](cards.md#prizes) explains how the server gives them.
- The client adds currency to its own balance when the reward popup closes, and cards at once.
- Cards that do not fit go to the mailbox (`economy/Rewards.ts`), and the reply pushes `exceedMaxCardInventory`.

## 1. Missions

### What is active today

| Kind                                | Table               | Active                                                  |
| ----------------------------------- | ------------------- | ------------------------------------------------------- |
| Daily (category 0)                  | `mss`, `type` 0     | yes                                                     |
| Weekly (category 1)                 | `mss`, `type` 1     | yes                                                     |
| Event (2)                           | `emd` with `emt`    | while one is on, see [section 8](#missions-of-an-event) |
| Star pass (3, 4)                    | `pms` with `sps`    | while one is on, see [star-passes.md](star-passes.md)   |
| New player, returning player (5, 6) | `emt` types 4 and 5 | no rows exist                                           |
| Song content (7)                    | `mct`, `mc`         | no, both tables are empty                               |

There are no one-off missions. The original daily and weekly ones, which `packages/content/src/regularMissions.ts` has as well:

| Code | Mission                | Goal | Reward         | Advances when                              |
| ---- | ---------------------- | ---- | -------------- | ------------------------------------------ |
| 0    | Watch an advertisement | 1    | 2000 RP        | An ad reward is granted. Not on our server |
| 1    | Daily Song Play I      | 1    | 3 headphones   | A song of today's group is cleared         |
| 2    | Daily Song Play II     | 1    | 1000 RP        | A song of the group of today's song, below |
| 3    | Daily Card Power Up    | 1    | 1500 RP        | A power up is tried, successful or not     |
| 4    | Daily Card Purchase    | 1    | 1 B grade card | Cards are bought in the shop               |
| 5    | Daily Mission Clear    | 4    | 1 A grade card | Another daily mission is completed         |
| 10   | Watch an advertisement | 7    | 1 A grade card | As 0. Not on our server                    |
| 11   | Weekly Song Play       | 20   | 5000 RP        | Any song is cleared, any difficulty        |
| 12   | Weekly Card Power Up   | 7    | 10000 RP       | As 3                                       |
| 13   | Weekly Card Purchase   | 7    | 1 A grade card | As 4                                       |
| 14   | Daily Mission Clear    | 5    | 1 S grade card | Mission 5 is completed                     |
| 15   | Weekly Mission Clear   | 4    | 50 diamonds    | Another weekly mission is completed        |

- **0 and 10 are left out**, because the patched game cannot show ads. The client only shows the missions it receives. Missions 5 and 15 can still be finished, but need all four of the others.
- **The admin panel can change them,** add others, and put some into a [pool](#the-pool). Without a change they are as in the table.

### How the server counts

Any part of the server reports what a player does with `did` (`missions/deeds.ts`): a cleared song, cards they got, a power up, bought cards, or attendance. At the end of the call, in the same transaction, `Missions.record` counts all of it for every mission that is on. `missions/progress.ts` has the rules. So a card counts wherever it is from: a pack, the mailbox, a box, or the reward of another mission.

What a mission can ask for is in `packages/content/src/missions.ts`:

| Goal                  | Conditions                                                                                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Clear songs           | Any song, one album or one song, a difficulty, at most so many misses or goods, at least so many super perfects or points, a full combo, and whether each song only counts once |
| Get cards             | Any, one artist, or one album or theme with or without a member, a lowest grade, only prism, with or without upgrades, and whether each card only counts once                   |
| Power up cards        | Tries or successes, one album, a lowest grade                                                                                                                                   |
| Buy cards, attendance | Only how many                                                                                                                                                                   |
| Finish other missions | In an event, those of the same tab or of the whole event, all or a number. Otherwise those of the same day or week                                                              |
| Finish daily missions | Only weekly: on how many days the mission for the others was finished                                                                                                           |

- "Finished" means that the goal is reached, not that the reward was claimed. Missions that count others do not count each other, except that the bonus of a tab counts for the event.
- Rehearsals do not count, and neither do results the server does not believe. Notes that are missing in a result count as misses.
- **No miss is what the game calls 3 stars.** A full combo is the same in the original songs, because only a miss ends a combo (`IngameView.OnMiss`). The server also compares the longest one with the number of notes.
- Every card used up in a power up is one try. A grade up is a try and a success, and its card counts as one from an upgrade.
- Purchases count cards, as the Korean text does, so a pack of 10 counts as 10. Limited packs count as well.
- Cards from a theme exchanger, the first deck and power-up cards do not count as cards that a player got.

**What the game knows decides.** It loads the missions with its tables when it starts, so the server uses those of the publication that the player logged in with. What was published since only takes missions away. If the goal or the reward of a mission is different now, claiming it gets -13002. The game says "This mission has ended. The list will be updated.", and the list comes without it (**seen live**). The next start brings the mission as it is now, with what the player has done.

**When staff change the missions of a day that has begun,** a mission that was claimed stays done, and the weekly mission about daily sets counts each day only once. `mission_progress.counted` has the days.

### The pool

Daily and weekly missions are always there, or in the pool. The panel says how many the server picks from it for each day or week. All of them take turns, by the date, so everyone has the same ones. A change of the pool starts with the next day or week.

A changed mission, a new one, one from the pool and the change at two in the morning were **seen live** on December 25, 2026. A game that is open in the lobby then loads the new missions by itself.

### Today's group and song

- Missions 1 and 2 have a `{0}` in their text or link that the client fills from the server's `conditionScript`.
- Mission 1 needs `{"group":1001}`. The Go button opens that group.
- Mission 2 needs `{"music":1001}`. The client fills in the name of the song and its group, such as "Clear 365 [Verse 1] by [#]" (**seen live**), and only that song counts.
- Both codes must exist in `grd` and `msd`. If `music` is missing, the mission popup breaks.
- The client fills the names in only if the `type` of the condition in `mdd` is 6 or 7, so new missions of this kind get rows 106 and 107. All others get 10000, for which it fills in the number and opens the link (`MissionAssist.GetCheckRandomDescription` and `GoMission`).
- How the original chose them is unknown. The server picks them from the mission date, the same for everyone. Hidden songs are left out, and songs published during the day wait until tomorrow.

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

| Key                                                            | Type           | Meaning                                                                   |
| -------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------- |
| `code`                                                         | short          | Row in `mss`. **An unknown code stops the login**                         |
| `category`                                                     | int            | 0 daily, 1 weekly. Above 3 stops the login                                |
| `status`                                                       | int            | 0 in progress, 1 reward ready, 2 claimed, 3 locked                        |
| `progress`                                                     | int            | Shown as `progress / value`. The server caps it at the goal               |
| `progressId`                                                   | int            | Unique for each player, mission and period. Must fit in 32 bits           |
| `conditionScript`                                              | object or null | **Not a string**, unlike in the table. Values must be integers            |
| `eventCode`, `groupCode`, `startedAt`, `endedAt`, `starPassID` | numbers        | Only for events and passes. Leave them out otherwise, but never send null |

Any code other than 1000 fails the login. In the lobby, a listed code makes the client ask again at once, over and over, until it succeeds.

### `updateMissionProgress` push

**The client never works out progress itself.** The server adds this to the reply of every call that advances a mission:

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
- The client finds the mission by `category` and `progressId` and replaces it. Unknown IDs are ignored. For events it looks for the list by `eventCode` first, and reads `groupCode` from the new object, so both have to be there.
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

| Code                   | Effect                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------------- |
| -13002                 | Opens popup 6058, then loads the list again. Sent for expired, unknown, unfinished and claimed missions |
| -13000, -13001, -13003 | Nothing visible, no hang                                                                                |

### Resets

A new day or week starts when the player's missions are next needed, with new `progressId`s. Rewards that were not claimed are lost, because the client can only show the current period. The original's handling is unknown.

### Condition scripts

`mdd.conditionScript` is a JSON string. All keys must match (AND), and `value` in the mission row is how often. The meanings come from comparing each script with its mission text. The client never checks one. `missions/originalGoals.ts` reads them for the retail seed, and stops at a key or type that it does not know. `originalMissions.test.ts` compares all of them with their texts, also those of star passes.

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

Some rows contradict their text. The text wins:

- `mss` codes 3 and 12 say "try", while their scripts say `success: 1`.
- Script 107 has `miss: 0`, while the mission says any difficulty and no more.
- `emd` 1624 says "6 Cards", while its script only counts prism cards.
- `emd` 2451 says '[&]', while its script says [#]. So two missions of that event ask for the same.
- Some type 6001 rows use `success` instead of `upgradeout`.
- `pms` 171, 176, 181, 186, 191, 196 and 201 say "upgrade not included", while their scripts count upgrades. The seed of the [star passes](star-passes.md#the-original-passes) corrects these seven.

In `emd` 944 to 948, only the English text is wrong: each has the one of the mission before it. The script fits the Korean text, so they get the right English ones.

**Songs called by the name of their theme.** Second verses have the title of the song in the list, such as "WOW [Verse 2]", while the texts call them by their theme, such as 'Time to Shine'. That is how the original did it. The theme 19003 is called "You and Me" in the tables, but 'Fairy Tale' in its event.

The fan build had other conditions for the daily missions, and the text of mission 2 without the song. An unchanged copy of the original table, from another fan build, confirms both corrections. The original had no text for popup 6058. `sslo build tables` corrects both, see [asset-tables.md](asset-tables.md#what-the-build-tool-changes).

### Closed kinds

| Call                                                      | Reply                                 |
| --------------------------------------------------------- | ------------------------------------- |
| `Mission.getContentMissionList` `[uid, token, "[codes]"]` | `[]`. Not called while `mct` is empty |

## 2. Attendance

### Order in the lobby

These run one after another when the lobby opens. A call marked "must succeed" leaves the lobby stuck if it fails with a listed code. `getGMEventInfo` is the exception: nothing waits for it, and it sends neither `uid` nor `token`.

| #   | Call                                                                                               | Must succeed              |
| --- | -------------------------------------------------------------------------------------------------- | ------------------------- |
| 1   | `Promotion.getAdminInfo`, and beside it `Promotion.getGMEventInfo` `[noticeVersion]`               | no                        |
| 2   | `LeagueWeekly.takeLeagueGiftAll`, after a song, or after a login unless a league reward is waiting | yes                       |
| 3   | Lobby tutorial, `PostBox.getMessageList`                                                           | no                        |
| 4   | `LeagueWeekly.getReward`, then `getRank`, only once the league has ended                           | see section 3             |
| 5   | `StarLeague.getRank`, only when the days left have changed                                         | yes                       |
| 6   | `Attendance.getNewAndComebackAttendanceInfo`                                                       | yes                       |
| 7   | `Attendance.checkEventAttendanceInfo`                                                              | yes                       |
| 8   | `Attendance.getAttendanceInfo`, once per KST day                                                   | failure restarts the game |
| 9   | `Store.getMembership`, only after step 8 ran                                                       | no                        |
| 10  | `Attendance.comebackAttendanceGetAndTake`, only after a push                                       | no                        |
| 11  | `Promotion.getNewsData`, at most once in 60 seconds                                                | no                        |

Two windows in between need no call: the event for signing up with an ID, which guests see after step 9, and a help picture at the end, the first time. **Seen live** at the second start: the attendance calendar, the reward, a confirmation, then the sign-up event. Other screens also show a help picture the first time they open.

### `Attendance.getAttendanceInfo`, params `[uid, token]`

`result` is one object with `day1` to `day31` (bool), `consecutiveCount` and `replenishmentCount`.

- The days are those of the current KST month. Missing keys count as false.
- If today is already true, the client skips the popup.
- `replenishmentCount` is never read, and there is no call to buy missed days back. The server sends 0.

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
- `attendanceConsecutiveReward`: a streak bonus, only on the day it is reached, and one object at most.

So a calendar cannot give wallpapers or profile pictures as they are: the diamonds for one that the player already has come with a tag of their own, and would not show. The original calendars have none.

| Code               | Effect                                                                   |
| ------------------ | ------------------------------------------------------------------------ |
| -12009             | "You have already received the attendance reward", then the popup closes |
| other listed codes | Error popup, then restart                                                |

### Daily rewards (`add`)

The row is found by `years`, `months`, `days`. Columns 1 to 8 are independent rewards, empty where `icon` is null, and the server grants every filled one. `headerIconType` only picks the calendar picture: 3 gift box, 4 birthday.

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

For packs, the quantity is the number of cards, not of packs. The meaning of each icon comes from its image name. `economy/originalPrizes.ts` also knows the icons of the event calendars (`eat`) and star passes (`fpr`, `ppr`).

- The original tables end in 2024, and the lobby crashes on a day without a row. `sslo build tables` repeats 2024 until the end of 2030.
- **Birthdays** are ordinary rows with an extra prism pack in column 1. There are 11 a year, one for each member. `birthdayName` holds artist codes for the message.

### Streak bonuses (`acd`)

Each month has five rows:

| `consecutive` | 5       | 10             | 16       | 22             | 28                   |
| ------------- | ------- | -------------- | -------- | -------------- | -------------------- |
| Reward        | 5000 RP | 1 A grade card | 10000 RP | 1 S grade card | 1 premium pack of 10 |

- The client marks a row as reached when `consecutiveCount >= consecutive`, using only the rows of the current month. The bar is full at 28.
- What the original counted is **not readable** from the client. `attendance/Attendance.ts` counts unbroken days within the month, so a missed day and the 1st both start the streak again.
- Each bonus pays at most once a month, or two short streaks would pay twice.

### Calendars of events and for new players

A calendar has up to 30 days with one to five gifts each. Each day that a player is there opens the next one, and an open gift can wait until the calendar ends. So a missed day only costs time.

Facts about the game were read from its code and layouts. Both original calendars of events, the one for new players, one with 30 days and every kind of gift, midnight in Korea, the end of a calendar and changes by staff while a player was in the game were **seen live** on December 25, 2026. `attendance/Calendars.ts` has the rules, and `content/calendarTables.ts` makes the tables. [admin.md](admin.md#attendance-calendars) explains how staff make them.

| Calendar    | `amt`                            | Days in `eat`       | When it is on                                                                      |
| ----------- | -------------------------------- | ------------------- | ---------------------------------------------------------------------------------- |
| Of an event | Type 0, a new row for each run   | The number of a run | While its [run](#an-event-and-its-runs) is on. The original ones are codes 1 and 4 |
| New players | Type 1, the original row, code 3 | 2                   | For 14 days, or as many as staff chose, once they switched it on                   |
| Play time   | Type 3, code 2, see below        | None                | Always                                                                             |

The game also knows type 2, for returning players. We do not use it, because they have [a window of their own](#returning-players).

**In the game:**

- **The lobby has a button only for new players.** It shows as long as `getNewAndComebackAttendanceInfo` returns an object whose `endAt` is still to come. `userType` from the login does not matter for it, so the server still sends 1 to everyone.
- **The calendar of an event only opens from a link,** `ss://attendance?code=<amt code>`, in a [news banner](news.md) or a mail. The panel offers to make the banner together with the run.
- **Only one calendar of an event can be on.** `EventAttendanceAssist.OpenEventAttendancePopup` reads day `i` of the calendar number `i`, and stops with an exception if there is none. So a second calendar would break one with a single day, and the panel refuses two at the same time.
- **The day changes at midnight in Korea.** An open window asks again five seconds later by itself, and opens the next day (**seen live**).
- **The window has 30 fixed places,** and shows the days in the order of the table. It scrolls to the last open day. A day with several gifts shows a present. A tap lists what is in it, as long as the day is not open yet (**seen live**).
- **Most pictures have room for the number** below. Limited cards from A on, power-up cards and cards to choose do not, so theirs is hidden if it is 1. A theme exchanger shows as a present, because its own picture would be tiny.
- **`popupStoreType` opens a shop for real money** after the window closes. It is true on days 1, 4 and 7 of the original calendar for new players, and always false in ours.
- **`eventPeriod`** is never read. The dates of a row and `endAt` decide.

**What counts as a day:** opening the lobby, or the calendar itself. The lobby sends the open calendars each time, and the original help for the second calendar no longer says that players have to open it. That the original counted this way is **unconfirmed**.

**What players get** is what their own game shows, from the publication that was live at their login. If staff change a gift or remove days meanwhile, players still get what they see (**seen live**).

**If staff end a calendar early,** or switch off the one for new players, it no longer counts days and gives no gifts. But the server still answers for it until the player's next login, as with [the missions of events](#missiongeteventmissionlist-params-uid-token). At midnight, the game asks again for a window that is open. After an error, or without the calendar for new players in the list, it would never stop loading (`EventAttendanceAssist.ChangeDay`). With the answer, the window goes on, and a claim says that the period has ended (**seen live**). When a calendar ends on its own date, the countdown stops at zero and the game does not ask again (**seen live**).

**Gifts that are missing in the panel:** wallpapers and profile pictures, because the diamonds for one that a player already has come under another tag, and the window would not show them. Random boxes are missing too.

#### `Attendance.getNewAndComebackAttendanceInfo`, params `[uid, token, userType, groups]`

Every time the lobby opens, and after a claim. `groups` is a JSON string with the calendars that the game has open, such as `"[2]"`. It holds those of events if `userType` is 0, so the server ignores both.

The result is a list, with one object while the player is new and staff have switched the calendar on, and `[]` otherwise. It stays there until its last day, also when every gift is taken. If staff switched it off since the login, `endAt` is now, so the button goes away.

```json
{
  "comebackAttendanceID": 0,
  "isTakeReward1": true,
  "isTakeReward2": false,
  "consecutiveCount": 2,
  "endAt": 1799280000000,
  "attendanceToken": 0
}
```

- `isTakeReward1` to `isTakeReward30` say which gifts are taken. All 30 have to be there.
- `consecutiveCount` is how many days are open, at least 1. A missed day does not lower it. It is never more than the calendar has, or the button would keep its red mark.

#### `Attendance.checkEventAttendanceInfo`, params `[uid, token, groups]`

Right after the one above. The game ignores the result. The server counts the day for the calendars of events that are on.

#### `Attendance.getEventAttendanceInfo`, params `[uid, token, type, group]`

When the player opens the calendar of an event, and at midnight. It returns one such object, and counts the day as well. The answer is only -12010 for a calendar that the player's game does not have.

#### `Attendance.newAndComebackAttendance`, params `[uid, token, type, group, day]`

A tap on an open gift. `day` counts from 1. The reply is a list of [rewards](#reward-objects). Only the ones with exactly the right tag are shown: `newAndComebackAttendance-event` for events, `-new` for new players. Several gifts come one after the other. An empty list, when all cards went to the mailbox, is safe: the game says that the inventory is full (**seen live**).

| Code                      | Effect                                                                                                                                                     |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| -12009                    | "You have already received the attendance reward", and then the calendar again (**seen live**). It still shows the day as open                             |
| -12010                    | "The attendance period has ended. The reward is not available.", then the window closes (**seen live**). Also for one that the player's game does not know |
| Other codes from the list | Error popup, then restart                                                                                                                                  |

### Returning players

Seven gifts, one a day, in a window that opens by itself, after the one about the sign-up event for guests (**seen live**). They are off until staff switch them on.

- **Who returns:** somebody whose last login was 30 days ago or more, by the date in Korea. The original number is unknown. `players.last_login_at` remembers the login. For players from before we wrote it down, it is their last session, or the last change in the `ledger`.
- **They have 14 days** for the seven gifts, counting the day of their return. A missed day costs nothing until then. This is our choice too.
- **At the login,** the server pushes `{"method":"comebackAttendanceAvailable","params":[]}` if there is a gift for today. The lobby then calls `Attendance.comebackAttendanceGetAndTake` `[uid, token]`, which claims it by itself.
- **The next gift** comes with the first login of another day. If the window is still open past midnight, the game asks for it after a tap (**seen live**).
- **The gifts** are in `cad`, code 0, with a picture, a text with `{0}` for the number, and the number.

```json
{
  "status": {
    "comebackAttendanceID": 0,
    "isTakeReward1": true,
    "isTakeReward2": false,
    "endAt": 1798675200000
  },
  "take": [
    { "tag": "comeback-1", "item": 29, "quantity": 5, "context": [], "providableItemCode": 0 }
  ]
}
```

- `isTakeReward1` to `isTakeReward7` include the gift of today.
- **`take` must not be empty,** or the lobby stops. Its first tag has to end in `-` and the number of the gift. If every card went to the mailbox, the server sends 0 rhythm points, which the game does not show. It says that the inventory is full, and the lobby goes on (**seen live**).
- A listed error code lets the lobby go on, without a window (**seen live**).

### Playtime rewards (`pta`)

This one is active until 2099. The client counts the minutes the game is open and resets them at midnight KST.

| Reward  | 1        | 2       | 3         | 4       | 5        | 6       |
| ------- | -------- | ------- | --------- | ------- | -------- | ------- |
| Minutes | 5        | 10      | 20        | 30      | 40       | 60      |
| Gift    | 1 C card | 1000 RP | 2 C cards | 2000 RP | 1 B card | 3000 RP |

**`Attendance.getPlayTimeAttendanceInfo`**, params `[uid, token, 1]`, when the lobby and the popup open. `result` has `isTakeReward1` to `isTakeReward6` (bool) and `createdAt`, which must be on the current KST day. Otherwise the client asks again after 2 seconds, twice, and then opens the popup as out of sync.

**`Attendance.playtimeAttendance`**, params `[uid, token, 1, number]` with `number` 1 to 6. The reply is an array of rewards, with any tag. Code -7010 shows the "inventory full" popup. Other listed codes just show the popup again.

**`Account.savePlayTime`**, params `[uid, token, number, 2]`, is sent when the player reaches the highest reward not yet claimed. The reply is ignored.

`Account.login` returns the same two values as `playTimeTakeable` and `playTimeStatus`. With status 2, the client raises its counter to at least that reward's minutes. This is how a second device or a reinstall catches up. The server sends the highest number saved today with status 2, or 0 and 0.

**The server cannot know how long the game was open**, and only refuses what is impossible (`attendance/Attendance.ts`):

- Reward `n` is allowed once its minutes have passed since midnight in Korea.
- Only players without a session count from their first login of the day. Those are new players, and ones who have not logged in for 30 days. Everyone else may have been playing since midnight.
- A saved time that cannot have passed is ignored, and a claim is refused with -1000. A second claim gets -12009.

## 3. Weekly league

In-game help: "20 players compete with the score sum of the highest song clear score per up to 5 groups each. The League ends at every 2 AM KST on Mondays. Top 5 players get promoted, whereas the lowest 5 players get demoted."

### Rules

- **Group size:** 20 at most (`gcd` 17). The client's list has exactly 20 places, so never send more rows.
- **Score:** the player's best cleared score in each song group (`groupData`) this week. The five best groups count. `score1` to `score5` are these scores, and the total is their sum.
- **Order:** higher total, then the earlier `updatedAt`, then the **higher** `objectID`. The client sorts again with this order, so the server uses the same.
- What `updatedAt` was is **unconfirmed**. The server sends the time of the newest song that counts, or the start of the week.

| Class   | Name              | Promoted | Demoted                     | Song RP bonus |
| ------- | ----------------- | -------- | --------------------------- | ------------- |
| 0, 1, 2 | Bronze I, II, III | top 5    | class 0 nobody, else last 5 | 0, 10, 20%    |
| 3, 4, 5 | Silver I, II, III | top 5    | last 5                      | 30, 40, 50%   |
| 6, 7    | Gold I, II        | top 5    | last 5                      | 60, 70%       |
| 8       | Gold III          | nobody   | last 5                      | 80%           |

The client shows this as the coming change, with ranks counted from 0, and `league/League.ts` decides by the same rule:

```
up      if rank < promote and score > 0
down    if degrade > 0 and (score == 0 or rank >= 20 - degrade)
same    otherwise
```

So **a player with no score is always demoted**, and "last 5" means places 16 to 20, not the last five real players.

- New players start in class 0. The original's choice is unknown, but it is the only class without demotion.
- The RP bonus is shown as "Weekly Play RP Bonus". `stageComplete` sends it as a reward tagged `leagueBonus`: `clearReward * (rate - 1)`, rounded down.

### Few players and NPCs

**The client fills empty places itself**, so the original game worked with small groups too:

- After every `getRank` and `getReward`, it adds NPCs until there are 20 rows. Names and pictures come from `npd` ("Dalcom 01" to "Dalcom 50").
- Each NPC gets a random score between 95% and 100% of the row above it. An NPC can never beat a real player. If the last real player has 0, all NPCs have 0.
- NPC names stay the same until the next league reward, but their scores change on every refresh. They cannot be tapped.

The server only sends real players and never mentions NPCs. With fewer than 6 players in a group, everyone who scored is promoted, and Gold III is reached after 8 active weeks. To make it harder, the server could send bots with `objectID` -1, which the client also treats as untappable. **Not built.**

The server puts a player into the fullest open group of their class when they first ask for a rank in a week, which keeps the few real players together. It opens a new group when all have 20.

### `LeagueWeekly.getRank`, params `[uid, token]`

Called at login, after every song and after a league reward.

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
      }
    ]
  },
  "invoke": []
}
```

- **The player's own row is required.** The client reads it without a null check, and finds it by both `objectID` and `nickname`, which must equal the login values. A row without songs is enough.
- `leagueClass` must exist in `lwi`.
- **Send -1 for a song that is missing.** With 0, the league screen does not open, because the client looks for the cover of song 0 (**seen live**). The server also sends -1 for songs that the player's game does not know yet.
- **The client copies `leaderCard` from this row into the player.** Send the current leader card, or it disappears.
- `lastWeekAverage` is indexed by class and shown as "Average League Score". A shorter list, even `[]`, is fine. The server sends the real averages, or 0 for a class without scores.
- Failure at login fails the login. After a song or a reward, it hangs.

### Ending a week

**`getRank` must keep returning the old league until its reward is claimed.** The client only asks for the reward if the `endAt` it received has passed. If the server moved on by itself, the reward would never be shown.

1. After Monday 02:00 KST, songs count for the new week. The old group keeps its scores, because they are always added up from the songs finished before that.
2. The player logs in. `getRank` returns the old league, with `endAt` in the past.
3. The lobby calls `getReward`. The server grants the reward and changes the class, once.
4. The client calls `getRank` again. Now the server puts the player into a new league.

If the player missed several weeks, only the last league they were in pays a reward. The client also calls `getRank` after a song that ends past 02:00. It gets the old league there too, and the song counts for the new week.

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

| Code               | Effect                                                          | Our server sends it                                          |
| ------------------ | --------------------------------------------------------------- | ------------------------------------------------------------ |
| -11001             | "Reward is not available until the league ends", then `getRank` | While no league has ended, also after a claimed one          |
| -11002             | No popup, goes straight to `getRank`                            | For a score of 0. Above class 0, the player still moves down |
| -11003             | "You have already claimed the league reward", then `getRank`    | Never                                                        |
| other listed codes | Hang                                                            | Never                                                        |

After -11002 and -11003, `getRank` must return a league that has not ended.

### Rewards (`lwr`)

`grade` is the rank counted from 0. The reward screen shows the first row that matches class and rank, and ignores the dates. The server pays exactly that:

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
- `grade` -1 may mean "everyone else". The client never shows it, so what was really paid is unknown. The server ignores these rows.

### Jump up

**Not built.** The client offers it after the ranking screen if `jumpedClass` is higher than `updateClass`. The server always sends them equal, because tickets are not sold and averages mean little with few players.

- `LeagueWeekly.jumpUp` `[uid, token]` costs one jump up ticket. On code 1000 the client removes 1 ticket and shows `jumpedClass` as the new class. **A listed error code hangs.**
- The ticket's text says it needs all of: a finished week, no demotion, and an average score above that of the league two tiers higher.

### `LeagueWeekly.takeLeagueGiftAll`, params `[uid, token]`

```json
{ "code": 1000, "result": [{ "senderID": 2, "quantity": 1, "provideItem": 11 }], "invoke": [] }
```

- The client adds **one headphone for each entry**, whatever `quantity` says, and shows who sent it.
- A matching reward exists in `stageComplete`: a tag containing `leagueGiftHeadPhone` opens "You have moved up in the Weekly League" with its quantity.
- It looks like overtaking someone gave both players headphones. The amounts are unknown, so the server always replies `[]` and never sends the tag.

## 4. Superstar league and arena

### Superstar league: closed, but must answer

Nothing in the normal menus opens it any more. The only way in is the link `ss://superstar`, so do not put that into news or messages. No code opens it from the lobby (**unconfirmed** for buttons hidden in the layouts).

`StarLeague.getRank` `[uid, token]` is still called at login and in the lobby, and must succeed. The server replies in `league/LeagueCalls.ts`:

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

- `curDay` is 1 for Monday.
- **`isReceived` true means "a reward is waiting"** and makes the lobby call `StarLeague.getDalcomStageReword` (spelled that way). The server always sends false.

The tables would support reopening it: `slr` has the rewards and `cmm` the rules (3 free plays a day, 3 headphones each, 20% and 30% extra score on days 6 and 7). Fees for replaying past days are missing. The other calls are `getWeekPlayMusic`, `changeMusic` `[uid, token, day]`, `dalcomStageStart` `[uid, token, day, difficulty, noticeVersion]` and `dalcomStageComplete`. None of them is built.

### Arena: removed

- The lobby skips all arena steps, the login step answers itself without a call, and the tables do not exist.
- No `Arena` call can happen in a normal game. The server knows none of them, so they get -1000.
- `isArenaMember` is always false and `arenaInfo` null.

## 5. Records

The calls are in [song-loop.md](song-loop.md). This section covers the rules around them.

### Monthly records

- `highscore` in `Game.getStageStatus` is the best score of the current KST month over all difficulties. Stars and all-perfect flags never reset.
- The client resets its own scores when the month changes, and shows how many songs have a monthly `highscore` of at least `myrecordQualifyingScore`. That is 3,000,000 for all songs.
- `Game.getMyRecords` only uses `yearMonth` and `highscore`. The client offers the last 3 years, but none before 2022 or the year the account was created.

**Monthly reward (`mrc`).** The tiers were the same in every month:

| Songs reached | Pack            | Diamonds | RP    |
| ------------- | --------------- | -------- | ----- |
| 1 to 6        | card pack 10    | 20       | 2000  |
| 7 to 12       | premium pack 5  | 40       | 4000  |
| 13 to 18      | premium pack 10 | 80       | 8000  |
| 19 to 24      | premium pack 30 | 120      | 16000 |
| 25 or more    | premium pack 30 | 160      | 24000 |

- "Monthly Progress Reward" in the "My Record" window shows them, with the player's own tier highlighted (**seen live**). The client picks the rows of the current month each time it opens.
- The original table ends in April 2024. Ours goes on from December 2026 to the end of 2030, see [asset-tables.md](asset-tables.md#what-the-build-tool-changes). **The row with code 1 must stay**, because the window does not open without it.
- There is no call to claim the reward, and no text for it. Ours comes [by mail](#rewards-for-records).

### World records

Each song has a ranking that starts again every quarter. `songs/WorldRecords.ts` works it out from the best scores of the months.

- **A season is a row in `wrc`** that covers now. The six original ones ended in March 2024. Ours are the quarters from October 2026 to the end of 2030, and follow each other without a gap. The original waited until a Thursday in the first days of a quarter.
- **The first one holds every score from before 2027.** So the ranking of all time from before there were seasons is still there, as the oldest one.
- The number of the season is `seasonCode`, not `code`. The game never shows it, only the dates.
- The client finds the current season again each time it needs it. So seasons change without a login, if the table had both when the game started.
- The order is higher score, then earlier `updatedAt`, then **lower** `objectID`, with 100 rows at most. This tie-break is the opposite of the weekly league's.
- **All scores are listed.** A text says that only scores above `worldrecordQualifyingScore` (3,500,000) are registered, but nothing shows that text, and the client only checked it until August 2020. With few players, a minimum would leave most rankings empty.
- **Between seasons and after the last one**, the season is -1, and the rankings show the best scores ever. Nothing in the game shows them during a season.
- If a season ends while the game is open, the loading screen can show the player's old best until the next login. The window is always right.
- The client's sort of a ranking overflows for scores of 10,737,418 and more.

### Rewards for records

`songs/RecordRewards.ts` sends them when the player's game loads the mailbox for the first time after a month or a season (**seen live**). They stay there for 30 days, and somebody who was away gets those of every month and season.

| For      | What                          | Condition                                                                                                   |
| -------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------- |
| A month  | The tier from the table above | Songs with 3,000,000 points or more in that month, on any difficulty                                        |
| A season | 30 diamonds for each song     | 3,500,000 points or more, and one of the first 100 places or as many points as the first. 100 songs at most |

- The game promises the reward of a season on its reward page, which also has the rule about equal points. The minimum is ours, from the text that is never shown.
- The table `record_rewards` has the months and seasons that a player was paid for.

## 6. Profile

**There is no player level or experience** in this version. `level` in the league rows is never shown.

`Account.getMyInfo` and `Account.changeMyInfo` are in [shop.md](shop.md).

### `Account.getStatistics`, params `[uid, token, targetUid]`

One entry for each type of statistic (`profile/Statistics.ts`, **seen live**):

```json
{
  "code": 1000,
  "result": [
    {
      "category": 0,
      "type": 1,
      "target": "1001",
      "value": 12,
      "updatedAt": 1798070400000,
      "endAt": 1798390800000
    }
  ],
  "invoke": []
}
```

| `type` | Statistic                                | `target`     | `value`    | Resets  | We send it |
| ------ | ---------------------------------------- | ------------ | ---------- | ------- | ---------- |
| 0      | Best score                               | song code    | score      | weekly  | No         |
| 1      | Most played song                         | song code    | plays      | weekly  | Yes        |
| 2      | Superstar: leader card of the best score | card as JSON | score      | weekly  | No         |
| 3      | Songs cleared all super perfect          |              | count      | monthly | Yes        |
| 4      | Plays                                    |              | count      | monthly | Yes        |
| 5      | Songs at the monthly record score        |              | count      | monthly | Yes        |
| 6      | Days attended                            |              | count      | monthly | Yes        |
| 7      | Best card book                           |              | group code | never   | No         |

- **The client never shows types 0, 2 and 7 from this reply**, on its own profile or on another one (`InfoAssist` and `LeagueUserInfoAssist::GetInfoStatisticsParams`). It takes the best score and the card from the row in the weekly league, and works out the best card book from the card book itself.
- For the types it shows, `value` must be there. A type that is missing shows 0, and no song.
- The numbers come from the stored songs and days. Rehearsals, songs that were not finished and results that were not believed do not count. If two songs have as many plays, the one played last wins.
- `category` is not used. An empty `target` is `""`.
- The card in type 2 is a JSON string: `{"objectID":1,"energy":10,"score":10,"level":1,"cardID":1001,"grade":0,"isEquip":true,"isLock":false,"isPrism":false}`.

`Account.setStatistics`, params `[uid, token, type, target, value]`, is sent by the client for types 0, 2 and 7 when it opens the profile and its own numbers differ from the reply. That is always so here. The server answers 1000 and saves nothing, because nobody would see it.

### `Game.getUserInfo`, params `[uid, token, targetUid]`

Opened by tapping a player in a ranking or in the search. `result` is `{"leagueInfo":{...},"arenaInfo":null}`, and both keys must exist. `leagueInfo` is a league row from `getRank` with `leagueClass` added.

`leagueInfo` must not be null, because the client then throws and the popup never opens. For a player who is in no league, such as someone who chose a nickname but never reached the lobby, the server sends a row without songs (`league/League.ts`).

## 7. Why nothing pays twice

The client sends plain numbers with no signature. Rewards, dates and periods come from the server's tables and clock, and never from the request. Each claim runs in one transaction that locks the player's row, and leaves something behind that cannot exist twice:

| Claim        | Unique for each             |
| ------------ | --------------------------- |
| Mission      | `progressId`, claimed once  |
| Attendance   | player and day              |
| Streak bonus | player, month and streak    |
| Playtime     | player, day and number      |
| Calendar     | player, run and day         |
| Comeback     | player and return, counted  |
| League       | player and week             |
| Records      | player, and month or season |

Missions, the league and records all depend on songs. [song-loop.md](song-loop.md#what-the-server-checks) says which results are believed.

## 8. Events

`emt` lists the events of all kinds. A row has the name, the help text, the pictures and the dates, and `eventCode` leads to the row in the table for its kind:

| `eventType` | Kind                      | Table | Original ones                     | On our server |
| ----------- | ------------------------- | ----- | --------------------------------- | ------------- |
| 1           | Collecting events         | `cet` | 14, and one that is only in `cet` | Yes           |
| 2           | Missions                  | `emd` | 99                                | Yes           |
| 3           | Star passes               | `sps` | 11                                | Yes           |
| 4, 5        | New and returning players |       | None                              | Not built     |

[Attendance calendars](#calendars-of-events-and-for-new-players) are not in `emt`, but have runs like the others.

All of them have ended. In our dump, each one even ends a minute before it starts. An unchanged copy of the table, from another fan build, has the real dates. Collecting events ran for two or three weeks, nearly always from 14:00 to 14:00 on a Thursday. The last ones ended on 4 September 2024.

### An event and its runs

**An event has no dates of its own.** It is on while a run of it is on the schedule, and the same one can run again later. Players start each run with nothing. The [admin panel](admin.md#events) changes both.

| What                                                       | Where                                                                                                  |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| An event: texts, pictures, boxes, missions, levels or days | Tables for each kind, such as `collecting_events`. A publication keeps those that it needs             |
| A run: the kind, the event, when it starts and ends        | `events` in `GameContent`, next to the schedule of themes                                              |
| What a player has in a run                                 | `collecting_progress`, `mission_progress`, `pass_progress` or `calendar_attendance`, by player and run |

- **The game sees each run as an event of its own,** with the number 10,000 plus the ID of the run, both in `emt` and in the table of its kind (`content/eventTables.ts`). The original rows stay as they are. IDs are never used again. The game keeps the number in 16 bits, so there is room for 22,767 runs.
- **The dates in the texts come from the run.** `{period}` stands for them in the texts of an event. So each run gets new texts, and publishing one makes every player load all texts again.
- **Runs that are over stay in the tables.** Without them, the next publication would change the texts again.
- **The server only counts a run that the player's game knows,** and that is on by the dates of both the newest publication and the one at their login.
- **Which can be on together:** only one collecting event and one calendar, and any number of events with missions and [star passes](star-passes.md), but not the same one twice.
- **For another kind of event,** add its table and a [kind of content](server.md#a-new-kind-of-content), then the kind to `GameEvent` and `EventRun` in `packages/content/src/events.ts`, and its rows to `eventTables.ts`. Each kind needs a table of its own, because an existing database only gets the originals of a kind while its tables are empty.

### Missions of an event

A page with tabs of missions, each with a reward, a bonus for finishing a tab, and one for everything. Read from `EventMissionControl`, `EventMissionAssist` and `MissionEventDetailPopup`.

An original event, one with a mission of each kind from the panel, all tabs, "Go", the bonuses, the end of an event and an update of the server in the middle of a day were **seen live** on December 25, 2026.

- **Where players find it:** in the mission window, on the tab "Event", in the order in which the runs were added to the schedule. The help is behind the magnifying glass. A red dot shows on the event, on the tab and on the button in the lobby while a reward waits there (**seen live**).
- **The banner** shows whole on the page. The list cuts off about 60 pixels on the left and right, and leaves out the minutes of the end (**seen live**).

- **The tabs:** the first one shows all missions. Then comes one for each `groupCode`, which has to count from 1 without gaps. The last one only shows the picture at the end, `eventImageTail`.
- **A row with `value` 0** gives the last tab its title. Its `groupCode` is one more than the last tab. Without it, the page cannot open. The original has one for each event, and we add one.
- **The first row of a tab** has its title, the line above its missions and its background: `tabTitleLocale`, `missionDescLocale` and `backgroundImage`. The others have null.
- **The order** is `groupCode`, then `orderIndex`.
- **The game finds the event by `emt.eventCode`,** and takes the first row that has it. So each run needs a number of its own there.
- **A mission without a link** has the same arrow as the others, and tapping it does nothing (**seen live**).
- `priorMission` is never read. Status 3, locked, only matters for new and returning players.
- `eventImageMain`, `eventImageHead` and `eventImageTail` are 1136 × 260, and `eventImageTailbg`, behind everything, is 1136 × 640. The game adds its language to these four. The background of a tab is 1136 × 1134, and is used as it is.

**The numbers of missions.** `MissionInfo.code` has 16 bits, and a number that is not in `emd` stops the login. Each run needs rows of its own, because the event is in them. `content/missionNumbers.ts` counts through the runs of a publication, from 10,001. The numbers only have to be unique in one publication, because its table replaces the one before, and the game remembers none of them. Runs that were over when it was published get none. So they never run out: there is room for about 800 events that are on or planned at the same time. The server always uses the numbers of the publication that the player logged in with. Progress belongs to our own number of a mission, in `event_missions`, which Postgres never gives twice.

**What is used again:** a text that the game has already keeps its number, with all its translations (`content/textBook.ts`). A run of an original event only adds two or three, such as the help with the new dates. Rewards get the picture and the name that they had in some original mission, and a plain picture of their kind otherwise (`content/rewardLooks.ts`).

**What we changed in the original texts,** besides the dates:

- During an event, its cards were in an album of their own, such as "[&] (Event)", which counted separately and was gone afterwards. Here they are in the real album from the start. So the lines about it are left out, and "(except event group)" as well. Cards of the theme count for missions about the album.
- Limited packs and cards can hold every limited theme here, so lines such as "Only Limited Themes updated before May 2023" are left out too.
- The names of two events went on with the text of their banner. They only have the first line.
- Three events in a row listed the dates of all three weeks. Each one only names its own now.

**Where "Go" leads:** links to the tabs 102, 103, 105 and 108 of the shop lead to the limited packs, 101. The last two do not exist in the tables, and the game stops at a tab that it does not find (`UriExecuteControl.OpenStorePopup`). If no limited theme is on sale during the event, 101 would only show an empty Home tab, so the link leads to the card packs, 2000. So do links to Home. All four kinds of links were **seen live**.

**Chuu** is in 48 of these events and in the last one, but only in the custom seed. See [admin.md](admin.md#what-we-changed-about-the-original-game).

### `Mission.getEventMissionList`, params `[uid, token]`

Called at login, when an event is opened that the game has no missions for yet, and after code -13002. `result` is a bare array with the missions of all events that are on, in the form of [`getMissionList`](#missiongetmissionlist-params-uid-token):

```json
{
  "code": 10001,
  "category": 2,
  "status": 0,
  "progress": 1,
  "progressId": 512,
  "createdAt": 1798070400000,
  "conditionScript": null,
  "eventCode": 10001,
  "groupCode": 1,
  "startedAt": 1798038000000,
  "endedAt": 1799125200000
}
```

- `eventCode` is the number of the run, and `groupCode` the tab.
- **The game never stops loading an event without missions** (**seen live**). It shows an event for as long as its own tables say, and makes the tabs from the missions it gets. So the server sends some for each tab, also if staff end the event early or take a tab out. They do not count any more, and claiming one gets -13002.
- An event starts by itself in the game: it is in the list when the player opens it again, and its missions are loaded then (**seen live**). The server sends them five seconds early, in case the clock of the phone is ahead.
- **When an event ends,** its page closes by itself and it leaves the list (**seen live**).
- The reward is claimed with [`getMissionReward`](#missiongetmissionreward-params-uid-token-progressid), like all others. After the end, the answer is -13002.
- An empty `reward`, when all cards went to the mailbox, works: the game says that the inventory is full and where the cards are (**seen live**).

### Collecting events

Some notes of every song carry an item, such as a candle. Hitting them collects it, and players open boxes with what they have.

Songs on each difficulty, all boxes, a full inventory, the daily limit, midnight, the end of an event and one that starts while the player is in the game were **seen live** on December 25, 2026, with Christmas Candle Collecting and a new event from the panel.

- **Where players find it:** in the mission window, on the tab "Event". While an event is on, the button for missions says "EVENT". The count in the list of songs opens the boxes too (**seen live**).
- **What a note with an item looks like:** pink, above a hexagon, and it bursts into a star. The picture of the item is only shown beside the count, during the song and after it (**seen live**).
- **Items in a song:** the game puts them on random notes while the song loads, on 10 for easy, 20 for normal and 30 for hard (`gcd` 3001 to 3003). A note gives its item unless it is missed, so a song without a miss brought exactly these numbers (**seen live**). Rehearsals have none.
- **What the server counts:** never more than these numbers, and nothing from results it [does not believe](song-loop.md#what-the-server-checks). The song has to begin and end during the event. `plays.event_items` keeps how many each song brought.
- **Only one can be on.** The game takes the first one it finds (`EventManagementControl.GetOpenCollect`), so the panel refuses two at the same time.
- **`eventItemEndAt`** in `emt` looks like an earlier end for collecting, but the game goes on with everything until the later of the two dates. We always send the same one.
- **An event that starts while the player is in the game** appears when they next enter the lobby, if they logged in after its publication. One that was published after their login needs a new start of the game (**seen live**).
- **When an event ends,** an open window closes by itself. If another one starts right then, the game shows the count and the wait of the old one, because it only asks once per start. The count is right after the next song or box, and the wait after a new start (**seen live**).
- **Pictures:** the list shows only about the middle 1,010 of the 1,136 pixels of a banner, and the end without its minutes. The game draws the blue cross on the background itself (**seen live**).

**The boxes.** The numbers are those of all original events, and the panel can change them for each event:

| Box                  | Type on the wire | Price       | When the game offers it                             |
| -------------------- | ---------------- | ----------- | --------------------------------------------------- |
| Normal               | 5                | 70 items    | Always                                              |
| Premium, free        | 6                | Nothing     | If none was opened today, or 8 hours after the last |
| Premium for items    | 7                | 300 items   | During the wait                                     |
| Premium for diamonds | 8                | 50 diamonds | During the wait                                     |

- **Every premium box counts,** also the free one: 5 a day, and each one starts the wait again. At midnight in Korea, both the count and the wait begin anew (`CollectEventControl.GetPremiumBoxOpenAvailable`, and the text `lcd` 21700305). A window that is open at that time shows it within seconds (**seen live**).
- **The columns of `cet`:** `openItemValue1` to `3` are the three prices, `openItemCooltime2` the wait in hours, and `openItemMaxcount` the number a day. `openItemCooltime1` is a wait for normal boxes that the game never reads.
- **One original event waits only 6 hours,** Birthday Card Collecting, although its text says 8. Ours says 6 in both places.
- **The server follows the same rule** (`events/Collecting.ts`), and allows five seconds for a clock that is ahead. It also accepts a paid box while a free one is ready.
- **If the inventory is full,** the game says so before it asks, and the server refuses as well. Cards that do not all fit go to the [mailbox](cards.md#when-it-is-full). The game does not check that before it opens a box (**seen live**).
- **A box gives one reward.** Several cards are shown one after the other, and a pack is opened like any other (**seen live**).

**The odds** are in the game's own texts, `lcd` 21700304 and 21700305. The magnifiers show these two for every event (rows 23 and 24 of `lpd`), and nothing reads `DescLocale1` and `DescLocale2` in `cet`. `packages/content/src/boxes.ts` has them, and `originalEvents.test.ts` compares the two. `/odds` shows them while an event is on. Where the text names a range, we chose the amounts, which are all as likely:

| Text                    | Amounts                                     |
| ----------------------- | ------------------------------------------- |
| 50 ~ 100 Diamonds       | 50, 60, 75, 90, 100                         |
| 50,000 ~ 200,000 RP     | 50,000, 100,000, 150,000, 200,000           |
| 100 ~ 300 Diamonds      | 100, 150, 200, 250, 300                     |
| 100,000 ~ 500,000 RP    | 100,000, 200,000, 300,000, 400,000, 500,000 |
| Cards, such as `*3 ~ 4` | Each number                                 |

"Limited Theme Prism Pack" is a prism pack from all limited themes, which the game calls Prism LE Pack.

**If an event has other boxes,** the server replaces the two texts with one made from its contents. If several events are still to come and their boxes differ, the text goes through all of them, because the game does not load it again when the next one starts. Both were **seen live**.

**The first event, Amusement Park Firework,** is older than the list in `emt`. It has no banner, so it needs one from the panel before it can run.

### `Promotion.getCollectEventInfo`, params `[uid, token, code]`

Called at login while an event is on, and when the window is open at midnight. `code` is `cet.code`.

```json
{
  "code": 1000,
  "result": {
    "ticketCount": 64,
    "normalCreatedAt": 1798174800000,
    "premiumCreatedAt": 1798174800000,
    "premiumTodayCount": 2
  },
  "invoke": []
}
```

- `ticketCount` is how many items the player has. `Game.stageComplete` sends the new number after a song, and the game ignores it below 1.
- The other keys are when the last box of each kind was opened, or null, and how many premium ones were opened today. The game works out the wait from them.
- If the event is not on for this player, the server sends zeros and null.

### `Promotion.playGotcha`, params `[uid, token, code, box]`

`box` is one of the types above.

```json
{
  "code": 1000,
  "result": {
    "receiveItem": [
      { "tag": "collectEvent", "item": 9, "quantity": 75, "context": [], "providableItemCode": 0 }
    ],
    "ticketCount": 34
  },
  "invoke": []
}
```

- `receiveItem` is a list of [rewards](cards.md#9-the-reward-object). The tag is not checked, and the original one is unknown.
- The game takes the diamonds from its own balance, and sets the items to `ticketCount`. It counts premium boxes and starts the wait by itself.
- If all cards went to the mailbox, the list is empty. The game then says that the inventory is full and the cards are in the mailbox, and goes back to the boxes (**seen live**).

| Code                     | Effect                                                                                                                                                                                                |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| -9008                    | "Coming Soon" in English, "the period has ended" in Korean, and the window closes (**seen live**). For an event that is over                                                                          |
| Others from the list     | Nothing visible, no hang                                                                                                                                                                              |
| Any other, such as -1000 | "Please relaunch the application" (**seen live**, also for [what follows](boot-flow.md#codes-worth-knowing)). For everything the game should not have asked, and if the boxes changed since the login |

# News

Banners in the lobby. Staff make them on the page "News" of the [admin panel](admin.md#news). Without any, the lobby shows an empty white box.

Facts about the game were read from its code and layouts (`NewsControl`, `LobbyNewsView`, `EventBannersAssist`, `UriExecuteControl`). Banners in both places, most links, both groups of languages and changes by staff while a player was in the game were **seen live** on December 25, 2026. **Unconfirmed** marks a guess. `apps/server/src/news/News.ts` makes the reply, and `packages/content/src/news.ts` describes a banner.

## Where they are

- **In the lobby:** a box of 330 × 120 at the top left. It shows one banner after the other, each for 5 seconds, with a row of dots over the lowest 18 pixels (**seen live**). The game does not change the size of the picture, so anything larger is cut off.
- **Behind the button "Event":** a window with two halves (**seen live**). The upper one is for events, with places of 330 × 240, and stretches every picture to that size. Without any, it says "There is no ongoing event at the moment." The lower one is for everything else, with places of 330 × 120, and is hidden without any.
- **So a banner that leads to an event has a second picture,** `eventPicture`. The panel makes it when the banner is saved, with the first one in the middle. A banner without it goes into the lower half.
- **After a change,** the window shows the old banners once more. It asks for the new ones when it opens, and has them the second time (**seen live**). A banner that is gone by then still opens what the player's game knows. That was safe with a calendar, a star pass and missions that staff had ended (**seen live**). A collecting event was not tried.

## `Promotion.getNewsData`, params `[uid, token]`

When the lobby opens, and when the player opens the window. The game asks at most once in 60 seconds. The result is a list:

```json
{
  "objectID": 12,
  "targetLanguage": 1,
  "image": "http://10.0.2.2:8080/cdn/custom/0a1b.png?v=860827134",
  "uri": "ss://attendance?code=10004",
  "orderIndex": 0,
  "externalUrl": 0,
  "textColor": "",
  "bannerLocate": 1,
  "bannerPosition": 0,
  "startAtuse": false,
  "endAtuse": false,
  "newIconUse": false,
  "popularIconUse": false,
  "deadlineIconUse": false,
  "startAt": 1798124400000,
  "endAt": 1799384400000
}
```

- **The names of the C# fields are different.** `NewsControl` reads `orderIndex`, `externalUrl`, `startAt` and `endAt`.
- **`objectID`** must be different for every row, because the game keeps the picture under it.
- **`targetLanguage`** is 0 for players in Korean, and anything else for all others. So a banner for everyone needs two rows, and one that is also in the window four.
- **`uri`** must be an address, or the game leaves the banner out. `ss://none` does nothing, because no part of the game has that name.
- **`externalUrl`** 1 opens an `https://` address in the browser of the phone, 0 in a window of the game.
- **`textColor`** must not be null. It is for the dates in the window, which `startAtuse` and `endAtuse` switch on.
- **`bannerLocate`** is 1 for the lobby and 0 for the window. `bannerPosition` is 0 for its lower half and 1 for the upper one.
- **`orderIndex`** sorts them. In the window, all events have to come before the others. A tap on the third event opens the third banner of the whole list, so one of the lower half between them makes every banner after it open the wrong thing (**seen live**).
- **The game compares the dates itself,** so a banner leaves on time. We only send those that are on, so a new one appears the next time that the game asks.

## Links

Staff choose a target from a list, so nobody has to know the links:

| Target              | Link                                                    | If it is not there                                                                                 |
| ------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Attendance calendar | `ss://attendance?code=<run>`                            | Nothing happens                                                                                    |
| Collecting event    | `ss://event?eventType=1&eventCode=<run>`                | Opens the one that is on, whatever the number. Without one, the game says that the event has ended |
| Event with missions | `ss://event?eventType=2&eventCode=<run>`                | The same words                                                                                     |
| Star pass           | `ss://starpass?eventCode=<run>&type=reward`             | **Unconfirmed**, because the server never sends it then                                            |
| A part of the shop  | `ss://store?menu=<tab>`, one of 101, 103, 2000 and 8000 | The game stops at a tab that is not in `smp`                                                       |
| Songs               | `ss://selectmusic`, with `group=` or `music=`           |                                                                                                    |
| A page on the web   | `https://…`, in the browser of the phone                |                                                                                                    |

`<run>` is 10,000 plus the ID of the run, as in [missions.md](missions.md#an-event-and-its-runs).

All of them were **seen live** while their target was there, except for limited packs, offers, artist packs and an album.

**The server changes a link that would lead nowhere:**

- An event that has not started yet or is over becomes `ss://none`, so a banner can also announce one (**seen live**).
- Without a limited theme or an offer on sale, these two tabs become the card packs.
- There are [two tabs for offers](shop.md#recommended-offers). A banner leads to the one with the first offer that is on sale.
- If the player's game does not know the event, the album or the song yet, the banner is missing until their next login.

**Only `https://` is allowed,** and only with characters that the game leaves alone. It takes spaces out of an address and decodes `%20` and the like. A name and password in front of the host are refused, because they hide where a link leads.

A banner whose event is not on the schedule any more, or whose song is hidden, waits like [everything else](admin.md) that names something players do not have.

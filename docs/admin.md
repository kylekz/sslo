# The admin panel

`apps/admin` is a separate website for running the game. It uses TanStack Start and TanStack Query, set up like cosmo-web, and stock shadcn components on Base UI in the Mira style.

## What it controls

| Page             | What it does                                                                           |
| ---------------- | -------------------------------------------------------------------------------------- |
| Themes           | Sets of cards: makes new ones, and changes the names, pictures and edges of any        |
| Groups           | The albums that cards and songs belong to, and the artists on them                     |
| Artists          | People, with the dates the game shows on their profile                                 |
| Songs            | Adds songs, changes their facts, beatmaps and look in the list, and hides them         |
| Card edges       | Borders of cards, made from two colours or a picture                                   |
| Wallpapers       | Pictures for the lobby, and how players get each                                       |
| Profile pictures | Sets with a picture for each member of an album                                        |
| Artist packs     | The voice and handwriting of an artist                                                 |
| Schedule         | Puts limited themes on sale for some days                                              |
| Events           | Runs the original events and star passes again, and makes new ones                     |
| Daily missions   | Changes the daily and weekly missions, and makes new ones                              |
| Shop             | Prices, what is on sale, and the terms of limited packs                                |
| Offers           | Wallpapers and profile pictures together, for some days                                |
| Song rewards     | Diamonds for cleared songs and for the first three stars                               |
| Publish          | Shows what differs from the live game, and publishes it                                |
| Players          | Finds players, shows what they own and what changed each balance, and sends them gifts |
| Gifts            | Sends a gift to everyone                                                               |
| Activity         | Lists changes by admins                                                                |

Everything but gifts only changes a draft, which all admins share. Players see it after the next publication.

## What players collect

The panel does not tell the original game from anything newer. A new database gets the original artists, groups, themes, cards, edges and songs from the [seeds](server.md#the-seeds), and from then on they can be changed like new ones. What players already have cannot be deleted, only changed. Songs can be hidden.

- **A group is an album.** Its cards are played in its songs, and a deck has one place for each member. LOONA has a group for each album, such as [+ +], and so do its units. Members can differ: HaSeul is not in [#], and Mix & Match only has three. A solo artist is a group with three cards of the same person. Groups have 3 to 12 members, because the game has no deck bonus for others.
- **The pictures of a group** are its emblem, the one in the card book and the background of its songs. Each member also has a round portrait, and a grey picture for cards the player does not have. The browser draws the grey one from a photo and the emblem.
- **A theme** is a set of cards for the members of a group. Regular ones are in every card pack. Limited ones are only sold while they are on the schedule. That cannot be changed later.
- **Cards** come from any photo, because the browser crops it to the size the game needs. The browser also draws the prism card, by laying `src/assets/prism-layer.png` over the photo. An admin can choose another picture for it. Members can be missing from a theme.
- **The lettering** is the name of a theme as two pictures, one on the cards and one below decks. The browser draws them, on cards in gold like the regular themes of the original game. Limited ones had a different lettering each, so your own pictures work too. It stays the same until the name changes or somebody replaces it.
- **Card edges** only need a border. The browser adds the letters, the stars and the dark parts for all five grades. It takes the letters, their glow and the stars from original edges, as the part they all have in common (`src/lib/edges.ts`). Finished pictures for single grades also work. [card-borders.md](card-borders.md) explains how to make a border.
- **Songs** come from a script that cuts the audio and makes the first beatmaps. The panel has an editor for the beatmaps. All songs of a group share a picture and two colours in the list of songs. [new-content.md](new-content.md#5-songs) and [songs.md](songs.md) explain all of it.

## Wallpapers, profile pictures, artist packs and offers

The original ones are there too, and can be changed like new ones. New ones come with the next publication, once their album or artist is in the game.

- **A wallpaper** is a square picture. Players get it as a reward, buy it in the shop for diamonds or RP, or have it for free. One for sale can also be a reward. Dates are optional. A free one stays free once it is published, because players may be using it.
- **A set of profile pictures** belongs to an album, with a picture for all of its members or only some. The browser cuts the circle. The album cannot be changed later. Once a set is published, pictures can be replaced and added, but not removed. Players who have the set already do not get the added ones.
- **An offer** has up to 10 wallpapers and sets, a price, a text and dates. Each player can buy it once. "Draw it from what is in it" makes the picture for the shop. The window about the offer lists what is in it by itself. One with only wallpapers is in the shop under "Lobby Wallpaper" > "Wallpaper Sets", and any other under "Recommended" > "Special offer!".
- **Players who have a part of an offer already** see that before they buy, and get 400 diamonds for each wallpaper and 30 for each picture. The panel warns you if that is more than the price. For offers in RP, the game only tells players who have as many diamonds as the price is RP, so the text says it to everyone.
- **An artist pack** needs handwriting, a voice, or both. Clips are found by the names of their files. Players keep a pack that you take off sale. For everyone else, the shop shows it with a lock. [new-content.md](new-content.md#an-artist-pack) lists what one needs. **Only use what the artist really said and wrote.**
- **Rewards** in events with missions, daily missions, star passes and gifts offer all of them. Gifts only have what is published. Boxes of collecting events cannot hold them.
- **To take something back:** before it is published, delete it. After that, change how players get it, take the pack off sale, or let the offer end. A change reaches players the next time they open the game, and until then the shop refuses the old price.

## When something new comes out

- **A theme** comes with the next publication after someone clicks "Release with the next publication". Putting a limited theme on the schedule releases it too.
- **A new group** comes once each member has a card in a released regular theme.
- **A new member of a group** also needs a card in a regular theme. Until then, players could not fill the new place, and their decks would be weaker. With the publication, every player gets that card in the mailbox, where it waits for a year. They see it after their next login.
- **A new song** comes once its group is in the game and has a picture for the list of songs.
- **Everything that has to wait** is listed on the publish page, and does not keep the rest from being published. Only a theme on the schedule that players could not get yet stops the whole publication.

Published cards stay in the game, because players can own them. There is one exception: when a theme moves to a group without some of its artists, their cards leave. Owners get another regular card of the same artist, at the same grade and level. If there is none, the theme cannot move. Themes cannot move to or from a solo artist either.

## What we changed about the original game

These changes are in the custom seed, together with our own albums. A database with only the retail seed does not have them:

- Chuu has her place in the six albums of LOONA that the game left her out of, with cards of her own.
- The group of yyxy is called beauty&thebeat, after the album.
- ARTMS has two groups instead of one: DALL with Virtual Angel, and Hyper-Ego with Blue Blood and without HaSeul. Both have new cards, borders and pictures, and new recordings of their first songs.
- Four members of ARTMS get their right names, and Chuu her own dates. The fan build had mixed them up. It also showed names in yyxy and ARTMS as on solo cards, such as "HeeJin Vocal".
- Chuu is in the events that ask for a card of each member of these albums. She has no card in their limited themes, so any card of hers from the same album counts. The last event asks for one more R card in each of them.
- yyxy has better copies of its photos, and Chuu's solo album another cover and complete cards.
- 5 diamonds for each of 10 songs a day, and 10 for the first three stars on each song and difficulty.

## Gifts

A gift can hold diamonds, rhythm points, headphones and theme exchangers. "Add something else" adds up to 20 other things: packs, cards, a card that the player can choose, power-up cards, wallpapers and profile pictures. Each thing arrives as a message of its own.

- **Gifts do not wait for a publication.** They arrive at once, cannot be taken back, and stay in the mailbox for 1 to 365 days.
- **Packs and cards can be about** all regular themes, all limited ones, one theme, one album or one artist. The cards are drawn when the player takes them.
- **Only what is published can be chosen.** A player who has not logged in since the last publication sees such a message after their next login.
- **Players who already have a wallpaper or a picture** get 400 or 30 diamonds for it, as the original game promised.

## Events

There are four kinds. While a collecting event is on, some notes in every song carry an item, and players open boxes with the ones they collect. An event with missions has a page with tabs full of things to do. In a star pass, missions give points, and points give levels with rewards. A calendar has gifts for each day that players come back. [missions.md](missions.md#8-events) and [star-passes.md](star-passes.md) have the rules of the game.

- **To bring an original event back,** click "Run" next to it, pick when it starts and ends, and publish. All 15 collecting events, 99 with missions, 11 star passes and 2 calendars are there. They have no dates of their own, and the game's texts show the ones you pick.
- **Only one collecting event can be on at a time,** because the game only finds one. The next one can start the minute the last one ends. Players who have the game open at that moment see the old count until they play or start it again. Any number of events with missions and star passes can be on together, but not the same one twice.
- **"Show a banner in the lobby"** makes a [banner](#news) that opens the event for as long as it is on. The panel draws it from the name and the picture of the event.
- **Players start each run with nothing.** What they did not spend or claim is lost when it ends. Only the [rewards of a star pass](star-passes.md#after-the-end) go to the mailbox.
- **To end an event early,** change its end, or remove it from the schedule. Either way, it is over for everyone with the publication. Missions and calendars stay on the screen of players who are in the game, but nothing can be claimed any more.
- **Texts** can have a Korean version. `{period}` stands for the dates.
- **An event can be deleted** if it is new and not on the schedule.

### Collecting events

- **A new event** needs a name, what players collect, three pictures and the contents of both boxes. It starts with the prices and boxes that all original events had. The browser crops the pictures. It makes the item as small as the original ones, in the middle of an empty picture.
- **Where the pictures go:** the item is beside the count, not on the notes. The game cuts off about 60 pixels on the left and right of the banner, and puts a blue cross on the background.
- **Weights** say how likely each thing in a box is. They do not have to add up to 100, and the panel shows the percentages. The game shows them to players too, and so does `/odds`.
- **Boxes only offer what is published,** as gifts do. They cannot hold wallpapers, profile pictures or a choice between cards.
- **Changing prices or boxes while it is on** makes the game ask players who then open a box to start it again, so that they see the new ones.

### Events with missions

- **A new event** can start empty, or as a copy of any other one. It needs a banner, a picture for its last page, one behind everything, and a background for each tab. The list of events cuts off about 60 pixels on the left and right of the banner.
- **A mission** asks for songs, cards, power ups, bought cards or attendance, about anything that players have after the next publication. The panel suggests the title, the text and where "Go" leads. They follow the goal until you write others.
- **A bonus** is a mission that asks for others: for all of a tab, all of the event, or a number of them. `{count}` in its text is the number, which follows when you add a mission.
- **Limited themes** are only in packs while they are on the schedule. The panel says so if you run an event whose missions ask for one that is not.
- **Changes while it is on** keep what players have done. They see new and changed missions after they open the game again. Until then, one whose goal or reward changed disappears from their list when they claim it.
- **An event waits** if it names something that players do not have, such as a theme that is not released or a hidden song. The publish page lists its missions.

### Star passes

- **A new pass** can start as a copy of any other one, or with 30 levels and missions that fill them in 8 days. It needs a banner and a picture of its best reward. The panel draws the one for the shop from that when you publish, unless you add your own.
- **Changing many levels at once** saves you from writing each of them. Points can go up step by step, a reward can go to every fifth level, and levels can come from another pass, all of them or only their points or rewards. Do it as often as you like before you save.
- **A level** has a premium reward, and mostly a free one. Wallpapers and profile pictures only show as a present, so add a picture for them.
- **Missions** belong to a weekday or a week of the pass. They give points and no other reward. "Use these for every day" copies those of one weekday to the others, and a new week starts with the missions of the one before.
- **Points** at the bottom of the page compare what missions give after each week with what the last level needs. When you run a pass, the panel says so for your dates, and warns you if nobody could finish it.
- **Prices** are in diamonds, for one level and for the premium pass. The premium pass is in the shop for as long as the star pass is on.
- **Changes while it is on** keep the points of players. If the levels or their prices change, the game asks players to start it again when they then take a reward or buy a level. Changed missions still pay as before until then. With another price for the premium pass, the shop tells them that it was updated.
- **A pass waits** if a mission or a reward names something that players do not have. The publish page lists its missions and levels.

### Attendance calendars

- **A calendar** has up to 30 days, with one to five gifts each, a name, a text above the days and one behind the question mark. A new one can start as a copy of any other one.
- **Changing many days at once** gives the same to some of them, such as every seventh, and more each time if you like. It can add to what the days have already.
- **Each day that a player comes** opens the next gift, and they can take it until the event ends. When you run a calendar, the panel says how many days they can miss, and warns you if nobody could get the last gift.
- **Players can only open it from a banner,** so the panel makes one unless you switch that off.
- **Only one calendar can be on at a time.** The game stops with two.
- **Wallpapers and profile pictures** cannot be in it. The game would show nothing to players who have them already.
- **Changes while it is on** reach players when they open the game again. Until then, they get what they see, also from a day that you removed.

## News

Banners in the lobby, and behind its button "Event". [news.md](news.md) explains what the game does with them.

- **A banner** has a picture of 330 × 120, which you can upload or let the panel draw with the name. Leave the lowest 18 pixels free, because the lobby shows its dots there. The name is only for the panel.
- **It opens** an event on the schedule, a part of the shop, songs, a page on the web, or nothing. The panel makes the link.
- **It is there** as long as its event, or on dates of its own. A banner that announces an event before it starts needs its own dates. Tapping it then does nothing yet.
- **Behind the button "Event",** banners of events are at the top in a higher place. The panel makes the picture for it from yours.
- **The arrows** change the order. A new banner comes first. Each one shows for 5 seconds.
- **A picture has one language.** Make one banner for players in Korean and one for all others if it has words on it.
- **Players see it** the next time they enter the lobby, from a minute after the last time on. If it opens something that their game does not know yet, they first have to open the game again.

## Welcome gifts

Gifts for new and for returning players, one a day. **Both are off until you switch them on** and publish.

- **New players** find a calendar in the lobby, for 14 days after they signed up or as many as you choose. Somebody who signed up earlier than that gets nothing.
- **Returning players** see a window with the gift of the day when they open the game, after 30 days or as many as you choose without a login. They have 14 days for all seven.
- **The gifts** start as those of the original game. They can only be about things that are published already.

## Daily missions

The five daily and five weekly missions of the original game can have other goals, rewards and texts, and leave the game. New ones are always there, or in the pool.

- **The pool:** the server picks as many as you set for each day or week, the same for everyone. All of them take turns. A change starts with the next day or week, at 2 in the morning in Korea.
- **Today’s album and song** come from the date. `{group}` and `{song}` stand for them in the text.
- **Players see changes** after they open the game again. What they have done so far still counts.
- **Missions that were live** cannot be deleted, only taken out of the game.

## What happens after publishing

- **Song rewards** count from the next song. The diamonds wait in the mailbox, added up in one message, because the result screen can only hand out rhythm points.
- **Prices and limited packs** reach a player the next time they open the game, because the game loads its tables then. Someone who is still playing cannot buy a product whose price changed. The shop tells them that it has new offers.
- **New texts** make every player download all of the game's texts again, about 9 MB. That happens with new names of themes, groups, artists and songs, and with every new run of an event or other dates for one.
- **Events with missions** mostly use texts that the game has already. The dates in the help are still new.
- **An event** starts by itself on its date, for everyone who has opened the game since it was published.
- **All dates are Korean.** A theme starts at midnight in Korea, and is gone at midnight after its last day. Events start and end at the minute you pick.

[server.md](server.md#what-the-admin-panel-publishes) explains how it works.

## Who can sign in

Members sign in with the ID and password they use in the game, if their `is_admin` flag is set. Guests have no password, so they cannot be admins.

```bash
sslo admin <ID>
sslo admin <ID> --off
```

- Only this command changes the flag. The panel itself cannot make anyone an admin.
- Taking the flag away locks an admin out at once, because every request looks at it.
- A login lasts 12 hours. It is separate from logins to the game, and ends when the password is reset.
- One network can try 20 passwords in 15 minutes for one ID, and all networks together 300, not counting those where the member signed in during the last 30 days. The panel and the game server each count for themselves.

## Running it

`sslo up` starts everything, with the panel at <http://localhost:3100>. To work on the code, `bun run dev` runs the game server and the panel from the source instead. The panel reads `.env` in the root folder, like the server. It needs a database that the game server has started with once, and the same `work` folder for names and card pictures.

For experiments, `sslo sandbox <name> --seed custom` starts both with a database and game files of their own. `sslo seed save` writes what you made there to git, for [every new database](server.md#the-seeds). `sslo album add <folder>` brings an album from `custom/` into the panel, `sslo wallpaper add <folder>` many wallpapers and their offers, and `sslo cards <nickname> "<theme>"` gives a player its cards.

[deployment.md](deployment.md) runs it for real, from its own Docker image. Without Docker, use `bun run build` and `bun run start` in `apps/admin`. Set `ADMIN_URL` to the address people use. With `https://`, or without the setting, browsers only store the panel's cookie over HTTPS. An `http://` address is fine in a private network that encrypts everything itself, such as Tailscale.

Behind a proxy, name its network in `TRUSTED_PROXIES`, such as `127.0.0.1/32` for one on the same computer. Otherwise every request seems to come from the proxy, and a stranger who enters wrong passwords locks out the admins as well.

## How it is built

- `lib/functions` holds the server functions, which the browser calls like normal ones. Each one uses `adminMiddleware`, except those in `session.ts`, which are about signing in. Hiding a page is not enough, because anyone can call the function behind it. The routes `pictures` and `recordings` check the admin themselves.
- `lib/server` never reaches the browser. `run` in `runtime.server.ts` runs an Effect with the shared services.
- `lib/queries` holds what the pages read, through TanStack Query.
- `Draft` (`draft.server.ts`) guards the draft. Every change locks it first, so two admins cannot undo each other. `ContentEditor` changes the schedules, the shop and song rewards, and publishes. `ThemeLibrary`, `GroupLibrary`, `SongLibrary` and `EdgeLibrary` change what players collect, `EventLibrary`, `MissionEventLibrary` and `StarPassLibrary` the events, `MissionLibrary` the daily and weekly missions, and `StoreLibrary` wallpapers, profile pictures, artist packs and offers. `Pictures` and `SongFiles` keep uploads.
- `ActivityLog` writes down each change in the same transaction. New pictures of single cards show up in the list of what a publication changed.
- `components/ui` comes from shadcn. Add more with `bunx --bun shadcn add <name>` in `apps/admin`.
- `main.ts` is the production server. It adds the security headers, so a file from another website has to be allowed there.

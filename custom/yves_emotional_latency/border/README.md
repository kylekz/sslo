# Card border "Emotional Latency"

`border.html` is the design: the small silver camera that Yves holds in the photos. The photo is its screen, with the date the album came out, and a few pixels are in the wrong place, because the album is called Soft Error. The title sits on the black wheel for the modes, so that the white emblem can be read. Everything in it is drawn by the page itself, without any pictures. `border.png` is made from it.

After a change, export it again. This also shows it on cards:

```bash
sslo album border yves_emotional_latency
```

[card-borders.md](../../../docs/card-borders.md) explains how to upload it, and how to make another border.

## The other pictures

The name is the headline of the newspaper in the third photo. Its letters are Helvetica Neue Condensed Black, which only macOS has.

| Page                            | Size       | What it is                                     |
| ------------------------------- | ---------- | ---------------------------------------------- |
| `../lettering/on-cards.html`    | `596,88`   | The name of the theme on cards                 |
| `../lettering/below-decks.html` | `932,180`  | The same below decks                           |
| `../news/banner.html`           | `1320,480` | The banner in the lobby, which shows the cards |
| `../event/item.html`            | `400,400`  | The roll of film that players collect          |
| `../event/background.html`      | `1100,590` | The darkroom behind the boxes                  |
| `../event/banner.html`          | `1136,260` | The banner in the list of events               |

`../event/darkroom.js` draws what the three pages of the event share. In the folder of a page, this exports it again, here the lettering on cards:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --disable-gpu --hide-scrollbars \
  --allow-file-access-from-files --virtual-time-budget=3000 \
  --default-background-color=00000000 --window-size=596,88 \
  --screenshot="$PWD/on-cards.png" "file://$PWD/on-cards.html"
```

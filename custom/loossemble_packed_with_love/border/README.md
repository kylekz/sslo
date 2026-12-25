# Card border "Packed with Love"

`border.html` is the design: an old tin lunch box with chipped enamel, like the furniture in the kitchen of the photos. Loossemble are the crew of a spaceship, so it has planets, rockets and lemons printed on it, and the title is in a round window, where the white emblem can be read. The bow and the flowers are ViVi's, the lemons Go Won's, and the handle has the colour of the album cover. Everything in it is drawn by the page itself, without any pictures. `border.png` is made from it.

After a change, export it again. This also shows it on cards:

```bash
sslo album border loossemble_packed_with_love
```

[card-borders.md](../../../docs/card-borders.md) explains how to upload it, and how to make another border.

## The other pictures

The letters are Noteworthy, which only macOS has.

| Page                            | Size       | What it is                                     |
| ------------------------------- | ---------- | ---------------------------------------------- |
| `../lettering/on-cards.html`    | `596,88`   | The name of the theme on cards                 |
| `../lettering/below-decks.html` | `932,180`  | The same below decks                           |
| `../news/banner.html`           | `1320,480` | The banner in the lobby, which shows the cards |
| `../event/item.html`            | `400,400`  | The lemon that players collect                 |
| `../event/background.html`      | `1100,590` | The kitchen table behind the boxes             |
| `../event/banner.html`          | `1136,260` | The banner in the list of events               |

`../event/kitchen.js` draws the table, the lunch boxes, the lemons and the flowers. In the folder of a page, this exports it again, here the lettering on cards:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --disable-gpu --hide-scrollbars \
  --allow-file-access-from-files --virtual-time-budget=9000 \
  --default-background-color=00000000 --window-size=596,88 \
  --screenshot="$PWD/on-cards.png" "file://$PWD/on-cards.html"
```

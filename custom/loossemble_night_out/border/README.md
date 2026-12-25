# Card border "Night Out"

`border.html` is the design: the fabrics of the five outfits in the photos, sewn together by hand. They wear them in the video of Girls' Night too, on their night out. The checks are Go Won's shirt, the tie-dye is YeoJin's, the denim and the black jeans are from all of them, and the orange jersey and the heart are ViVi's. The heart is a patch behind the title, so that the white emblem can be read. Everything in it is drawn by the page itself, without any pictures. `border.png` is made from it.

After a change, export it again. This also shows it on cards:

```bash
sslo album border loossemble_night_out
```

[card-borders.md](../../../docs/card-borders.md) explains how to upload it, and how to make another border.

## The other pictures

The letters are Rockwell, which only macOS has.

| Page                            | Size       | What it is                                     |
| ------------------------------- | ---------- | ---------------------------------------------- |
| `../lettering/on-cards.html`    | `596,88`   | The name of the theme on cards                 |
| `../lettering/below-decks.html` | `932,180`  | The same below decks                           |
| `../news/banner.html`           | `1320,480` | The banner in the lobby, which shows the cards |
| `../event/item.html`            | `400,400`  | The patch that players collect                 |
| `../event/background.html`      | `1100,590` | The denim jacket behind the boxes              |
| `../event/banner.html`          | `1136,260` | The banner in the list of events               |

`../event/patches.js` draws the denim, the patches and the pins. In the folder of a page, this exports it again, here the lettering on cards:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --disable-gpu --hide-scrollbars \
  --allow-file-access-from-files --virtual-time-budget=9000 \
  --default-background-color=00000000 --window-size=596,88 \
  --screenshot="$PWD/on-cards.png" "file://$PWD/on-cards.html"
```

# Card border "City Glow"

`border.html` is the design: the sleeve of a techno record, as a city at night. Blue Blood is a very fast club track, and the album's lettering looks like that of old techno records. One line runs around the photo like a stroke of that lettering, with its slant, its jumps and its cuts. It is a motorway from above: white and amber lights come, pink and violet ones go. They are the colours of the light in the photos. Next to it are lit windows, and at the bottom left is the E of the lettering, redrawn. A violet record looks out on the right. The title is on a small sign in the same shape, so that the white emblem can be read. Everything in it is drawn by the page itself, without any pictures. `border.png` is made from it.

After a change, export it again. This also shows it on cards:

```bash
sslo album border artms_city_glow
```

[card-borders.md](../../../docs/card-borders.md) explains how to upload it, and how to make another border.

## The other pictures

The letters are not a font. `../lettering/letters.js` draws them, close to the lettering of the album. It only has the letters that the pages need. A new one is one line: its width, and the middle line of its strokes.

| Page                            | Size       | What it is                                            |
| ------------------------------- | ---------- | ----------------------------------------------------- |
| `../lettering/on-cards.html`    | `596,88`   | The name of the theme on cards                        |
| `../lettering/below-decks.html` | `932,180`  | The same below decks                                  |
| `../news/banner.html`           | `1320,480` | The banner in the lobby, which shows the cards        |
| `../event/banner.html`          | `1136,260` | The banner of the star pass, in the list of events    |
| `../event/preview.html`         | `570,603`  | The best rewards of the star pass, next to its levels |

`../news/city.js` draws the city and the motorways of both banners. The star pass is shared with the theme "Call Me Stunner", so its two pictures also use the cards and the fur of `artms_call_me_stunner`. In the folder of a page, this exports it again, here the lettering on cards:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --disable-gpu --hide-scrollbars \
  --allow-file-access-from-files --virtual-time-budget=12000 \
  --default-background-color=00000000 --window-size=596,88 \
  --screenshot="$PWD/on-cards.png" "file://$PWD/on-cards.html"
```

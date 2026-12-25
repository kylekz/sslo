# Card border "Burning Heart"

`border.html` is the design: an old print with a white margin that burns away, because BURN is about burning old memories and starting anew. There are no flames, only charred paper and a glowing line, so that it does not look like the border of BURN itself. The song was postponed in 2025 because of the wildfires in Korea, so nothing in this folder shows a burning field. Everything in the border is drawn by the page itself, without any pictures. `border.png` is made from it.

After a change, export it again. This also shows it on cards:

```bash
sslo album border artms_burning_heart
```

[card-borders.md](../../../docs/card-borders.md) explains how to upload it, and how to make another border.

## The other pictures

The letters are Didot, which only macOS has. It is close to the title of BURN.

| Page                            | Size        | What it is                                     |
| ------------------------------- | ----------- | ---------------------------------------------- |
| `../lettering/on-cards.html`    | `596,88`    | The name of the theme on cards                 |
| `../lettering/below-decks.html` | `932,180`   | The same below decks                           |
| `../news/banner.html`           | `1320,480`  | The banner in the lobby, which shows the cards |
| `../event/banner.html`          | `1136,260`  | The banner in the list of events               |
| `../event/backdrop.html`        | `1136,640`  | Prints of older songs that burn                |
| `../event/tab.html`             | `1136,1134` | Behind the missions                            |
| `../event/footer.html`          | `1136,260`  | The best reward                                |

`../event/burnt.js` draws the burning prints, the charred paper and the sparks. In the folder of a page, this exports it again, here the lettering on cards:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --disable-gpu --hide-scrollbars \
  --allow-file-access-from-files --virtual-time-budget=9000 \
  --default-background-color=00000000 --window-size=596,88 \
  --screenshot="$PWD/on-cards.png" "file://$PWD/on-cards.html"
```

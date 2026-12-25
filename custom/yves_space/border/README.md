# Card border "Space"

`border.html` is the design: one slim bar of polished silver, and the wire bow that Yves wears in the hair. The photos only show it from the side, but it is on the back of the blue album. The photos are calm and have a lot of empty space, so there is nothing else, and the title stands directly on the photo. Everything in it is drawn by the page itself, without any pictures. `border.png` is made from it.

After a change, export it again. This also shows it on cards:

```bash
sslo album border yves_space
```

[card-borders.md](../../../docs/card-borders.md) explains how to upload it, and how to make another border.

## The other pictures

The name is about distance: room for one person. So the letter in the middle has a lot of room, and a fine line measures it, as in a technical drawing. In the event, a red present and a red chair stand alone in a circle of tape on the floor of the studio. The letters are Futura, which only macOS has.

| Page                            | Size        | What it is                                        |
| ------------------------------- | ----------- | ------------------------------------------------- |
| `../lettering/on-cards.html`    | `596,88`    | The name of the theme on cards                    |
| `../lettering/below-decks.html` | `932,180`   | The same below decks                              |
| `../news/banner.html`           | `1320,480`  | The banner in the lobby, which shows the cards    |
| `../event/banner.html`          | `1136,260`  | The banner in the list of events                  |
| `../event/backdrop.html`        | `1136,640`  | The empty studio of the photos with one red chair |
| `../event/tab.html`             | `1136,1134` | Behind the missions                               |
| `../event/footer.html`          | `1136,260`  | The best reward                                   |

`../event/space.js` draws the name, the measuring line, the studio, the silver wire with its bow, the present and the chair. In the folder of a page, this exports it again, here the lettering on cards:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --disable-gpu --hide-scrollbars \
  --allow-file-access-from-files --virtual-time-budget=6000 \
  --default-background-color=00000000 --window-size=596,88 \
  --screenshot="$PWD/on-cards.png" "file://$PWD/on-cards.html"
```

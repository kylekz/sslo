# Card border "After Midnight"

`border.html` is the design: a black leather jacket whose zip is open, with the photo inside. The scales of the leather are Go Won's jacket in the photos, and the stars are the studs on ViVi's belt. The red moon behind the title is a sewn patch, so that the white emblem can be read. The pins are the parts of the Halloween event: a ghost for trick, a candy for treat, and the moon for midnight. The ghost wears a space helmet and a ship takes a pumpkin along, because Loossemble are the crew of a spaceship. The pull of the zip is a coffin. Everything in the border is drawn by the page itself, without any pictures. `border.png` is made from it.

After a change, export it again. This also shows it on cards:

```bash
sslo album border loossemble_after_midnight
```

[card-borders.md](../../../docs/card-borders.md) explains how to upload it, and how to make another border.

## The other pictures

The letters are Luminari, which only macOS has. Its capital M looks like two letters, so the pages write a large small one instead.

| Page                            | Size        | What it is                                     |
| ------------------------------- | ----------- | ---------------------------------------------- |
| `../lettering/on-cards.html`    | `596,88`    | The name of the theme on cards                 |
| `../lettering/below-decks.html` | `932,180`   | The same below decks                           |
| `../news/banner.html`           | `1320,480`  | The banner in the lobby, which shows the cards |
| `../event/banner.html`          | `1136,260`  | The banner in the list of events               |
| `../event/backdrop.html`        | `1136,640`  | The open jacket with patches and pins          |
| `../event/tab.html`             | `1136,1134` | Behind the missions                            |
| `../event/footer.html`          | `1136,260`  | The best reward                                |

`../event/jacket.js` draws the leather, the zip, the moon with the clock, the pins and the letters. In the folder of a page, this exports it again, here the lettering on cards:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --disable-gpu --hide-scrollbars \
  --allow-file-access-from-files --virtual-time-budget=9000 \
  --default-background-color=00000000 --window-size=596,88 \
  --screenshot="$PWD/on-cards.png" "file://$PWD/on-cards.html"
```

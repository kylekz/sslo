# Card border "Call Me Stunner"

`border.html` is the design: the white outfits of the photos, which they wear in the video of Born Stunner too. The fur is from Choerry's coat, the white leather with studs from the top below it, and the bow is tied from the laces of her heels. The silver wheels at the bottom are Kim Lip's necklace. JinSoul's stone hangs behind the title, so that the white emblem can be read on blonde hair. Hers is rough and orange. Here it is cut and red, like their eyes. Everything in the border is drawn by the page itself, without any pictures. `border.png` is made from it.

After a change, export it again. This also shows it on cards:

```bash
sslo album border artms_call_me_stunner
```

[card-borders.md](../../../docs/card-borders.md) explains how to upload it, and how to make another border.

## The other pictures

The letters are no font. They are drawn by hand in the style of the title of Born Stunner, in `../lettering/spiky.js`.

| Page                            | Size       | What it is                                     |
| ------------------------------- | ---------- | ---------------------------------------------- |
| `../lettering/on-cards.html`    | `596,88`   | The name of the theme on cards                 |
| `../lettering/below-decks.html` | `932,180`  | The same below decks                           |
| `../news/banner.html`           | `1320,480` | The banner in the lobby, which shows the cards |

`../lettering/outfit.js` draws the fur, the belt with studs and the stone. The banner of the star pass in `artms_city_glow` uses the fur too. In the folder of a page, this exports it again, here the lettering on cards:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --disable-gpu --hide-scrollbars \
  --allow-file-access-from-files --virtual-time-budget=9000 \
  --default-background-color=00000000 --window-size=596,88 \
  --screenshot="$PWD/on-cards.png" "file://$PWD/on-cards.html"
```

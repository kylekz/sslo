# Card border "Magic the ARTMS"

`border.html` is the design: a light blue tarot card, after the first fan club kit of ARTMS from 2024. It has the phases of the moon on both sides, a moon with wings, and an arrow with a star for its head. The III stands for the third anniversary, where tarot cards have their number. Everything in it is drawn by the page itself, without any pictures. `border.png` is made from it.

After a change, export it again. This also shows it on cards:

```bash
sslo album border artms_magic
```

[card-borders.md](../../../docs/card-borders.md) explains how to upload it, and how to make another border.

## Lettering

`../lettering/on-cards.html` and `below-decks.html` are the name of the theme, in the same style. The game colours the one below decks dark blue, so `below-decks-white.html` is the same in white, which can be read there. The letters are Optima, which only macOS has. In the folder `lettering`, this exports one of them again. The other ones are `932,180` large.

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --disable-gpu --hide-scrollbars \
  --default-background-color=00000000 --window-size=596,88 \
  --screenshot="$PWD/on-cards.png" "file://$PWD/on-cards.html"
```

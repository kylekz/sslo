# Card border "Secret Santa"

`border.html` is the design: sticks of red and white sugar, for the Santa outfits and the tree on the photos. A wreath with a dark middle hangs behind the title, so that the white emblem can be read. Everything in it is drawn by the page itself, without any pictures. `border.png` is made from it.

After a change, export it again. This also shows it on cards:

```bash
sslo album border artms_secret_santa
```

[card-borders.md](../../../docs/card-borders.md) explains how to upload it, and how to make another border.

## Lettering and banner

`../lettering` has the name of the theme on cards (`596,88`) and below decks (`932,180`), and `../news/banner.html` the banner for the lobby (`1320,480`), which shows the cards with this border. The letters are SignPainter, which only macOS has. In the folder of a page, this exports it again, here the lettering on cards:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --disable-gpu --hide-scrollbars \
  --allow-file-access-from-files --virtual-time-budget=3000 \
  --default-background-color=00000000 --window-size=596,88 \
  --screenshot="$PWD/on-cards.png" "file://$PWD/on-cards.html"
```

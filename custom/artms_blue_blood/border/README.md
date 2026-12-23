# Card border "Blue Blood"

`border.html` is the design: liquid chrome with blue blood running down, inspired by the trauma version of the album Hyper-Ego by ARTMS. Everything in it is drawn by the page itself, without any pictures. `border.png` is made from it.

After a change, export it again with Google Chrome from this folder:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --disable-gpu --hide-scrollbars --window-size=270,360 --force-device-scale-factor=4 --default-background-color=00000000 --screenshot=border.png "file://$PWD/border.html"
```

Then upload `border.png` in the admin panel under "Card edges". The panel adds the letters of the grades, the stars, the dark bands and the glow.

## Making another border

Copy this folder to `custom/<theme>/border/` and keep these rules:

- The page is 270 × 360 pixels, the size of large card edges in the game. The export is four times as large.
- The card is at x 22, y 21 and has a size of 226 × 318. The space around it is for things that stick out or glow.
- The frame covers about 8 to 14 pixels at the rim of the card. Further inside is the photo.
- The panel draws over the letter (x 20–120, y 17–109) and the stars (x 38–74, y 163–312). The game shows the emblem of the group at the top right and the name of the artist at the bottom right.
- Players mostly see cards at 85 × 120 pixels. Thin lines and small text disappear there.
- Keep the background of the page transparent.

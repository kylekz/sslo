# Making card borders

A border is one transparent picture. The admin panel adds the letters, stars, dark bands and glow of all five grades to it. We draw borders as a web page with inline SVG, and Chrome turns the page into the picture. The first one is `custom/artms_blue_blood/border/border.html`.

## Steps

1. **Collect ideas.** Look at the photos and the cover of the album, and note colours, materials and objects. Draw them yourself. No photos or logos go into the border.
2. **Look at original borders** in the panel, under "Card edges". Most have one large ornament at the bottom left, another at the top right, and small sparkles in between.
3. **Copy** the `border` folder of the album that is closest to your idea to `custom/<folder>/border/`, and change `border.html`. Start with other colour tables, which make a new material without new shapes.
4. **Export and preview it:**

   ```bash
   cd apps/admin
   sslo album border <folder>
   ```

   This writes `border.png` next to the page, and prints where the preview is. The preview shows the border on normal, prism and small cards. It uses `custom/<folder>/<member>/card.jpg`, or the cards of other themes if there are none yet. Only the emblem and the name are stand-ins.

5. **Bring it into the panel** with `sslo album add`, see [new-content.md](new-content.md#6-into-the-panel). By hand, upload `border.png` under "Card edges", and pick it on the page of the theme.

Start with two or three rough drafts of different ideas, and compare them on a card before finishing one. On an empty background, all of them look good.

The preview needs Google Chrome and the `work` folder. Set `CHROME` if Chrome is not in the usual place on a Mac. The same command also previews a `border.png` from another program, if there is no `border.html`.

## Rules

- **Size:** the page is 270 × 360 pixels, like large card edges in the game. The export is four times as large.
- **Card:** it is at x 22, y 21, and is 226 × 318 large. The space around it is for things that stick out or glow, and nothing may touch the edge of the page.
- **Frame:** it covers about 8 to 14 pixels at the rim of the card. Further inside is the photo. Single thin things, such as a drip, can reach further.
- **Taken places:**

  | What                    | Where              |
  | ----------------------- | ------------------ |
  | Letter of the grade     | x 20–120, y 17–109 |
  | Five stars              | x 38–74, y 163–312 |
  | Gold star of grade R    | x 34–81, y 239–288 |
  | Dark band with the name | from y 255 down    |
  | Level at grade R        | x 44–62, y 292–320 |
  | Emblem of the album     | x 179–231, y 36–88 |

  The name of the theme is above the name of the artist, at the bottom right.

- **If the white emblem cannot be read** on pale photos, put something dark behind it that belongs to the idea, such as the glass ball of `artms_the_carol_3_0`, or darken the corner softly, as `artms_born_stunner` does. Small cards have no emblem, so what is behind it has to look right without one.
- **Small cards** are 85 × 120 pixels, and players see them most. Thin lines, small patterns and text disappear there. Large shapes and strong contrasts stay.
- **Light and dark photos** both have to work. A soft shadow below the frame helps on light ones.
- **No rainbow colours,** because prism cards already have them.

## Materials

The filters `chrome` and `blood` in `border.html` turn flat shapes into something round and shiny. Any shape in their layers gets the material, so most of the work is drawing outlines.

Each filter has a table of colours for red, green and blue. It runs from the side in the shade to the side in the light, and the middle is what faces the viewer. Bright values next to dark ones look like metal, and slow changes look like liquid or plastic. Other tables make other materials without changing any shape:

| Material    | Filter   | Red                                                                                    | Green                                                                                  | Blue                                                                                   |
| ----------- | -------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Gold        | `chrome` | `0.55 0.78 0.50 0.25 0.12 0.10 0.22 0.52 0.80 0.98 1.00 0.82 0.55 0.72 0.99 1.00 1.00` | `0.34 0.52 0.30 0.13 0.05 0.04 0.11 0.32 0.56 0.82 0.96 0.58 0.33 0.48 0.86 0.97 0.92` | `0.08 0.16 0.07 0.02 0.01 0.01 0.02 0.07 0.18 0.42 0.72 0.18 0.06 0.14 0.50 0.78 0.60` |
| Red lacquer | `blood`  | `0.95 1.00 0.80 0.42 0.25 0.32 0.58 0.78 0.90 0.97 1.00 1.00 1.00 1.00 1.00 0.98 0.95` | `0.20 0.35 0.10 0.02 0.00 0.00 0.01 0.02 0.04 0.10 0.28 0.85 1.00 0.75 0.40 0.25 0.18` | `0.18 0.30 0.10 0.02 0.01 0.02 0.04 0.06 0.08 0.14 0.30 0.85 1.00 0.75 0.40 0.26 0.20` |

The glow around the frame and the star at the bottom left have their own colours.

## What works and what does not

- **Works well:** metal, glass, liquid, lacquer, leather, neon and light. They need few shapes and get their looks from the filters.
- **Hard:** flowers, lace, fabric and animals. They live from painted details. Use a drawing program for those, and export a transparent PNG file in the same size.
- **Do not use `feDiffuseLighting` or `feSpecularLighting`.** They only compare neighbouring pixels, which leaves visible steps at four times the size. The two filters compare places further apart instead.
- **Export without the graphics card,** as the script does. With it, the edges come out slightly different, so the picture could change with the computer.
- **Keep scripts in the page as `type="module"`.** Otherwise names such as `top` belong to the browser already, and the page stays empty.

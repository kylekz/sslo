import { draw, withPicture } from "@/lib/pictures";

/** How light a colour is to the eye, from 0 to 1. */
const lightnessOf = ([red, green, blue]: ReadonlyArray<number>): number =>
  ((red ?? 0) * 0.299 + (green ?? 0) * 0.587 + (blue ?? 0) * 0.114) / 255;

const toHex = (colour: ReadonlyArray<number>): string =>
  `#${colour.map((part) => Math.round(part).toString(16).padStart(2, "0")).join("")}`;

/** White text can be read on everything darker than this. */
const LIGHT = 0.6;

/** The picture of an album for the list of songs. The place behind the song gets the colour that is most common in it. */
export const albumLook = (file: File) =>
  withPicture(file, async (picture) => {
    const side = Math.min(picture.width, picture.height);
    const square = [(picture.width - side) / 2, (picture.height - side) / 2, side, side] as const;
    const image = await draw("album", (context, width, height) => {
      context.imageSmoothingQuality = "high";
      context.drawImage(picture, ...square, 0, 0, width, height);
    });
    const canvas = new OffscreenCanvas(1, 1);
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("this browser cannot draw");
    context.imageSmoothingQuality = "high";
    context.drawImage(picture, ...square, 0, 0, 1, 1);
    const colour = Array.from(context.getImageData(0, 0, 1, 1).data.subarray(0, 3));
    return {
      picture: image,
      colour: toHex(colour),
      textColour: lightnessOf(colour) > LIGHT ? "#222222" : "#ffffff",
    };
  });

import prismLayer from "@/assets/prism-layer.png";
import type { SoloPosition } from "@sslo/content/catalog";
import { PICTURE_SIZES, type PictureKind } from "@sslo/content/pictures";

/** Draws a picture in one of the exact sizes the game needs. */
export const draw = async (
  kind: PictureKind,
  paint: (canvas: CanvasRenderingContext2D, width: number, height: number) => void,
): Promise<File> => {
  const { width, height } = PICTURE_SIZES[kind];
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("this browser cannot draw");
  paint(context, width, height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (blob === null) throw new Error("this browser cannot make PNG files");
  return new File([blob], `${kind}.png`, { type: "image/png" });
};

/**
 * Fills the whole canvas with a picture, and cuts off what sticks out on two sides. `focus` says which part of the
 * height stays, from 0 for the top to 1 for the bottom.
 */
const fill = (context: CanvasRenderingContext2D, picture: ImageBitmap, focus = 0.5) => {
  const { width, height } = context.canvas;
  const scale = Math.max(width / picture.width, height / picture.height);
  const [drawnWidth, drawnHeight] = [picture.width * scale, picture.height * scale];
  context.imageSmoothingQuality = "high";
  context.drawImage(
    picture,
    (width - drawnWidth) / 2,
    (height - drawnHeight) * focus,
    drawnWidth,
    drawnHeight,
  );
};

/** Opens a picture for as long as it is drawn. */
export const withPicture = async <A>(file: Blob, use: (picture: ImageBitmap) => Promise<A>) => {
  const picture = await createImageBitmap(file);
  try {
    return await use(picture);
  } finally {
    picture.close();
  }
};

/** How much a pixel stands out from the four around it. This looks like the small cards of the original game. */
const SHARPNESS = 0.17;

/** Shrinking a photo this much makes it soft, so the original small cards were sharpened as well. */
const sharpen = (context: CanvasRenderingContext2D) => {
  const { width, height } = context.canvas;
  const image = context.getImageData(0, 0, width, height);
  const before = Uint8ClampedArray.from(image.data);
  const around = [-4, 4, -width * 4, width * 4];
  for (let index = 0; index < before.length; index += 4) {
    // Next to the round corners is nothing to compare with
    if (around.some((step) => before[index + step + 3] !== 255)) continue;
    for (const channel of [index, index + 1, index + 2]) {
      const value = before[channel] ?? 0;
      const difference = around.reduce(
        (sum, step) => sum + value - (before[channel + step] ?? 0),
        0,
      );
      image.data[channel] = value + difference * SHARPNESS;
    }
  }
  context.putImageData(image, 0, 0);
};

/** Card edges have round corners, which square pictures would stick out of. */
const cardOutline = ({ canvas: { width, height } }: CanvasRenderingContext2D, rim = 0) => {
  const outline = new Path2D();
  outline.roundRect(rim, rim, width - 2 * rim, height - 2 * rim, width / 20);
  return outline;
};

/** The original small cards show a bit less of the photo than the large ones, so that faces stay easy to see. */
const paintCloser = (
  context: CanvasRenderingContext2D,
  paint: (context: CanvasRenderingContext2D) => void,
) => {
  const { width, height } = context.canvas;
  context.save();
  context.translate(width / 2, height / 2);
  context.scale(1.09, 1.09);
  context.translate(-width / 2, -height / 2);
  paint(context);
  context.restore();
};

const drawCard = async (paint: (context: CanvasRenderingContext2D) => void) => {
  const [small, large] = await Promise.all([
    draw("smallCard", (context) => {
      context.clip(cardOutline(context));
      paintCloser(context, paint);
      sharpen(context);
    }),
    draw("largeCard", (context) => {
      context.clip(cardOutline(context));
      paint(context);
    }),
  ]);
  return { small, large };
};

export const cardPictures = (file: File) =>
  withPicture(file, (picture) => drawCard((context) => fill(context, picture)));

/** Lays the rainbow light of prism cards over a photo. See draw-prism-layer.ts for how it is made. */
export const prismPictures = async (file: File) => {
  const layer = await (await fetch(prismLayer)).blob();
  return withPicture(file, (picture) =>
    withPicture(layer, (light) =>
      drawCard((context) => {
        fill(context, picture);
        context.globalCompositeOperation = "hard-light";
        context.drawImage(light, 0, 0, context.canvas.width, context.canvas.height);
      }),
    ),
  );
};

/** Everything outside of the circle stays empty. */
const clipToCircle = (context: CanvasRenderingContext2D) => {
  const radius = context.canvas.width / 2;
  context.beginPath();
  context.arc(radius, radius, radius, 0, 2 * Math.PI);
  context.clip();
};

/** Faces are in the upper part of most photos. */
const FACE = 0.1;

export const portraitPicture = (file: File) =>
  withPicture(file, (picture) =>
    draw("portrait", (context) => {
      clipToCircle(context);
      fill(context, picture, FACE);
    }),
  );

const FONT = '"Inter Variable", sans-serif';

/** Makes a long name small enough to fit. */
const fitFont = (
  context: CanvasRenderingContext2D,
  name: string,
  style: string,
  largest: number,
  width: number,
) => {
  context.font = `${style} ${largest}px ${FONT}`;
  const size = Math.min(largest, (largest * width) / context.measureText(name).width);
  context.font = `${style} ${size}px ${FONT}`;
};

/** Writes a solo artist's name and position in one line that ends at the right, smaller if it does not fit. */
const drawSoloName = (
  context: CanvasRenderingContext2D,
  name: string,
  position: SoloPosition,
  place: { nameSize: number; positionSize: number; width: number; right: number; baseline: number },
) => {
  const [bold, thin] = [`700 ${place.nameSize}px ${FONT}`, `300 ${place.positionSize}px ${FONT}`];
  context.save();
  context.letterSpacing = "-0.5px";
  context.font = bold;
  const nameWidth = context.measureText(name).width;
  context.font = thin;
  const start = context.measureText(position).width + 4;
  const scale = Math.min(1, place.width / (nameWidth + start));
  context.translate(place.right, place.baseline);
  context.scale(scale, scale);
  context.fillStyle = "white";
  context.textAlign = "right";
  context.fillText(position, 0, 0);
  context.font = bold;
  context.fillText(name, -start, 0);
  context.restore();
};

/** Regular themes of the original game have their name in this colour on cards. Limited ones all look different. */
const GOLD = "rgb(255 198 0)";

/** The game shows theme names as pictures, a small one on cards and a large one below a deck. */
export const namePictures = async (name: string, isLimited: boolean) => {
  await document.fonts.load(`700 28px ${FONT}`, name);
  const [smallName, largeName] = await Promise.all([
    draw("smallName", (context, width, height) => {
      context.textAlign = "right";
      if (isLimited) {
        fitFont(context, name, "italic 600", 16, width - 6);
        context.fillStyle = "white";
        context.shadowColor = "black";
        context.shadowBlur = 3;
        context.textBaseline = "middle";
        context.fillText(name, width - 3, height / 2);
      } else {
        fitFont(context, name, "700", 20, width - 4);
        context.letterSpacing = "-0.5px";
        context.fillStyle = GOLD;
        context.fillText(name, width - 2, 17);
      }
    }),
    draw("largeName", (context, width, height) => {
      fitFont(context, name, "700", 28, width - 12);
      context.fillStyle = "white";
      context.shadowColor = "rgb(255 255 255 / 60%)";
      context.shadowBlur = 5;
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(name, width / 2, height / 2);
    }),
  ]);
  return { smallName, largeName };
};

/** Fits a finished lettering into its place, which is on the right for the small one and in the middle below decks. */
export const ownNamePicture = (kind: "smallName" | "largeName", file: File) =>
  withPicture(file, (picture) =>
    draw(kind, (context, width, height) => {
      const scale = Math.min(width / picture.width, height / picture.height);
      const [drawnWidth, drawnHeight] = [picture.width * scale, picture.height * scale];
      const left = kind === "smallName" ? width - drawnWidth : (width - drawnWidth) / 2;
      context.imageSmoothingQuality = "high";
      context.drawImage(picture, left, (height - drawnHeight) / 2, drawnWidth, drawnHeight);
    }),
  );

/** The part of a picture that is not empty, and how much of that part is filled. */
const contentOf = (picture: ImageBitmap) => {
  const canvas = new OffscreenCanvas(picture.width, picture.height);
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("this browser cannot draw");
  context.drawImage(picture, 0, 0);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  let [left, top, right, bottom, filled] = [canvas.width, canvas.height, 0, 0, 0];
  for (let index = 0; index < canvas.width * canvas.height; index++) {
    if ((data[index * 4 + 3] ?? 0) < 64) continue;
    const [x, y] = [index % canvas.width, Math.floor(index / canvas.width)];
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + 1);
    bottom = Math.max(bottom, y + 1);
    filled++;
  }
  const [width, height] = [right - left, bottom - top];
  return { left, top, width, height, share: filled / (width * height) };
};

/** Where the album's sign is on a grey card, and how large it can be. Signs of thin lines are taller than solid ones. */
const SIGN_PLACES = {
  smallCard: { left: 4, top: 4, width: 34, thin: 16, solid: 14 },
  largeCard: { left: 9, top: 8, width: 78, thin: 38, solid: 28 },
} as const;

const drawSign = (
  context: CanvasRenderingContext2D,
  emblem: ImageBitmap,
  place: (typeof SIGN_PLACES)[keyof typeof SIGN_PLACES],
) => {
  const { left, top, width, height, share } = contentOf(emblem);
  if (width <= 0) return;
  const isThin = share < 0.15;
  const scale = Math.min(place.width / width, (isThin ? place.thin : place.solid) / height);
  const sign = new OffscreenCanvas(Math.ceil(width * scale), Math.ceil(height * scale));
  const signContext = sign.getContext("2d");
  if (signContext === null) throw new Error("this browser cannot draw");
  signContext.imageSmoothingQuality = "high";
  signContext.drawImage(emblem, left, top, width, height, 0, 0, width * scale, height * scale);
  if (isThin) {
    // Lines that become thinner than a pixel would almost disappear
    const image = signContext.getImageData(0, 0, sign.width, sign.height);
    for (let index = 3; index < image.data.length; index += 4) {
      image.data[index] = Math.sqrt((image.data[index] ?? 0) / 255) * 255;
    }
    signContext.putImageData(image, 0, 0);
  }
  context.drawImage(sign, place.left, place.top);
};

/** Takes most of the colour and half of the light out of a photo. */
const drawGrey = (context: CanvasRenderingContext2D, picture: ImageBitmap) => {
  const { width, height } = context.canvas;
  fill(context, picture);
  // Not every browser has filters for drawing
  context.globalCompositeOperation = "saturation";
  context.fillStyle = "rgb(0 0 0 / 75%)";
  context.fillRect(0, 0, width, height);
  context.globalCompositeOperation = "source-over";
  context.fillStyle = "rgb(0 0 0 / 46%)";
  context.fillRect(0, 0, width, height);
};

/**
 * The grey and dark version of a card, which stands for one the player does not have. It shows the artist's name, the
 * position of solo artists, and the sign of the album, if there is one yet. The rim of the small one is empty, like in
 * the original game.
 */
export const placeholderPictures = async (
  file: File,
  name: string,
  emblem?: string,
  position?: SoloPosition,
) => {
  await document.fonts.load(`700 26px ${FONT}`, name);
  const sign =
    emblem === undefined ? undefined : await createImageBitmap(await (await fetch(emblem)).blob());
  return withPicture(file, async (picture) => {
    const [small, large] = await Promise.all([
      draw("smallCard", (context, width, height) => {
        context.clip(cardOutline(context, 1));
        paintCloser(context, () => drawGrey(context, picture));
        sharpen(context);
        if (sign !== undefined) drawSign(context, sign, SIGN_PLACES.smallCard);
        fitFont(context, name, position === undefined ? "700" : "500", 15, width * 0.88);
        context.letterSpacing = "-0.3px";
        context.fillStyle = "white";
        context.textAlign = "center";
        if (position === undefined) return context.fillText(name, width / 2, height * 0.93);
        context.fillText(name, width / 2, height * 0.8);
        context.font = `italic 300 16px ${FONT}`;
        context.fillText(position, width / 2, height * 0.94);
      }),
      draw("largeCard", (context, width, height) => {
        context.clip(cardOutline(context));
        drawGrey(context, picture);
        if (sign !== undefined) drawSign(context, sign, SIGN_PLACES.largeCard);
        if (position !== undefined) {
          return drawSoloName(context, name, position, {
            nameSize: 18,
            positionSize: 17,
            width: 200,
            right: 214,
            baseline: 295,
          });
        }
        fitFont(context, name, "700", 24, width * 0.8);
        context.letterSpacing = "-0.5px";
        context.fillStyle = "white";
        context.textAlign = "right";
        context.fillText(name, width * 0.93, height * 0.927);
      }),
    ]);
    return { small, large };
  });
};

/** The name of an artist, which the game puts on their cards. Solo artists have their position behind it. */
export const letteringPicture = async (name: string, position?: SoloPosition) => {
  await document.fonts.load(`700 22px ${FONT}`, name);
  return draw("lettering", (context, width, height) => {
    if (position !== undefined) {
      return drawSoloName(context, name, position, {
        nameSize: 22,
        positionSize: 17,
        width: width - 4,
        right: width - 1,
        baseline: 21,
      });
    }
    fitFont(context, name, "700", 22, width - 4);
    context.fillStyle = "white";
    context.textAlign = "right";
    context.textBaseline = "middle";
    context.fillText(name, width - 2, height / 2);
  });
};

/** The name with each position. */
export const soloLetteringPictures = async (name: string) => {
  const [Vocal, Dance, Rhythm] = await Promise.all([
    letteringPicture(name, "Vocal"),
    letteringPicture(name, "Dance"),
    letteringPicture(name, "Rhythm"),
  ]);
  return { Vocal, Dance, Rhythm } satisfies Record<SoloPosition, File>;
};

/** A name on a dark background, for groups without a photo. */
const drawTitle = (context: CanvasRenderingContext2D, name: string, size: number) => {
  const { width, height } = context.canvas;
  const shade = context.createLinearGradient(0, 0, width, height);
  shade.addColorStop(0, "rgb(38 38 48)");
  shade.addColorStop(1, "rgb(12 12 18)");
  context.fillStyle = shade;
  context.fillRect(0, 0, width, height);
  fitFont(context, name, "700", size, width * 0.875);
  context.fillStyle = "white";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(name, width / 2, height / 2);
};

/** The pictures of a group without photos. Its sign is the name in a circle, like the one of [+ +]. */
export const titlePictures = async (name: string) => {
  await document.fonts.load(`700 72px ${FONT}`, name);
  const [emblem, cover, background] = await Promise.all([
    draw("emblem", (context, width, height) => {
      context.strokeStyle = "white";
      context.lineWidth = 2;
      context.beginPath();
      context.arc(width / 2, height / 2, width / 2 - 2, 0, 2 * Math.PI);
      context.stroke();
      fitFont(context, name, "700", 24, width - 16);
      context.fillStyle = "white";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(name, width / 2, height / 2);
    }),
    draw("cover", (context) => drawTitle(context, name, 48)),
    draw("background", (context) => drawTitle(context, name, 72)),
  ]);
  return { emblem, cover, background };
};

/** A group's round sign. */
export const emblemPicture = (file: File) =>
  withPicture(file, (picture) =>
    draw("emblem", (context) => {
      clipToCircle(context);
      fill(context, picture);
    }),
  );

/** The wide picture of a group in the card book. */
export const coverPicture = (file: File) =>
  withPicture(file, (picture) => draw("cover", (context) => fill(context, picture, 0.3)));

/** Continues the colours at one edge of a photo to the edge of the canvas, too blurred to recognise. */
const stretchEdge = (
  context: CanvasRenderingContext2D,
  picture: ImageBitmap,
  from: number,
  top: number,
  height: number,
) => {
  const strip = new OffscreenCanvas(12, 2);
  const stripContext = strip.getContext("2d");
  if (stripContext === null) throw new Error("this browser cannot draw");
  stripContext.imageSmoothingQuality = "high";
  stripContext.drawImage(picture, 0, from, picture.width, picture.height / 8, 0, 0, 12, 2);
  context.imageSmoothingQuality = "high";
  context.drawImage(strip, 0, top, context.canvas.width, height);
};

/** How many pixels a background takes to go from the photo to the blurred part. */
const FADE = 70;

/**
 * What is behind the notes of a group's songs. The game fills the screen with this square, so phones only show the
 * middle of it. Like in the original ones, a wide photo gets blurred parts above and below, which tablets show.
 */
export const backgroundPicture = (file: File) =>
  withPicture(file, (picture) =>
    draw("background", (context, width, height) => {
      const photoHeight = (picture.height * width) / picture.width;
      const top = (height - photoHeight) / 2;
      if (top <= 0) return fill(context, picture);
      stretchEdge(context, picture, 0, 0, height / 2);
      stretchEdge(context, picture, (picture.height * 7) / 8, height / 2, height / 2);
      const photo = new OffscreenCanvas(width, photoHeight);
      const photoContext = photo.getContext("2d");
      if (photoContext === null) throw new Error("this browser cannot draw");
      photoContext.imageSmoothingQuality = "high";
      photoContext.drawImage(picture, 0, 0, width, photoHeight);
      const fade = photoContext.createLinearGradient(0, 0, 0, photoHeight);
      fade.addColorStop(0, "transparent");
      fade.addColorStop(FADE / photoHeight, "black");
      fade.addColorStop(1 - FADE / photoHeight, "black");
      fade.addColorStop(1, "transparent");
      photoContext.globalCompositeOperation = "destination-in";
      photoContext.fillStyle = fade;
      photoContext.fillRect(0, 0, width, photoHeight);
      context.drawImage(photo, 0, top);
    }),
  );

/** The items of the original game are this large, in the middle of a much larger empty picture. */
const ITEM_SIZE = 32;

/** Puts a whole picture into the middle, with nothing around it. */
const fit = (context: CanvasRenderingContext2D, picture: ImageBitmap) => {
  const { width, height } = context.canvas;
  const scale = Math.min(width / picture.width, height / picture.height);
  const [drawnWidth, drawnHeight] = [picture.width * scale, picture.height * scale];
  context.imageSmoothingQuality = "high";
  context.drawImage(
    picture,
    (width - drawnWidth) / 2,
    (height - drawnHeight) / 2,
    drawnWidth,
    drawnHeight,
  );
};

/** Pictures that are uploaded one by one, before what they are for is saved. */
export const uploadedPictures = {
  eventBanner: (file: File) =>
    withPicture(file, (picture) => draw("eventBanner", (context) => fill(context, picture))),
  eventBackdrop: (file: File) =>
    withPicture(file, (picture) => draw("eventBackdrop", (context) => fill(context, picture))),
  eventTab: (file: File) =>
    withPicture(file, (picture) => draw("eventTab", (context) => fill(context, picture))),
  passPreview: (file: File) =>
    withPicture(file, (picture) => draw("passPreview", (context) => fit(context, picture))),
  shopPack: (file: File) =>
    withPicture(file, (picture) => draw("shopPack", (context) => fit(context, picture))),
  smallWallpaper: (file: File) =>
    withPicture(file, (picture) => draw("smallWallpaper", (context) => fill(context, picture))),
  largeWallpaper: (file: File) =>
    withPicture(file, (picture) => draw("largeWallpaper", (context) => fill(context, picture))),
  profilePicture: (file: File) =>
    withPicture(file, (picture) =>
      draw("profilePicture", (context) => {
        clipToCircle(context);
        fill(context, picture, FACE);
      }),
    ),
  /** The game draws the button itself, so these only have the letters. */
  handwriting: (file: File) =>
    withPicture(file, (picture) => draw("handwriting", (context) => fit(context, picture))),
  artistPack: (file: File) =>
    withPicture(file, (picture) => draw("artistPack", (context) => fill(context, picture, FACE))),
  artistPackDetails: (file: File) =>
    withPicture(file, (picture) =>
      draw("artistPackDetails", (context) => fill(context, picture, FACE)),
    ),
  newsBanner: (file: File) =>
    withPicture(file, (picture) => draw("newsBanner", (context) => fill(context, picture))),
  /** A finished banner in the middle of a higher picture, which goes on in its colours above and below. */
  newsEvent: (file: File) =>
    withPicture(file, (picture) =>
      draw("newsEvent", (context, _, height) => {
        stretchEdge(context, picture, 0, 0, height / 2);
        stretchEdge(context, picture, (picture.height * 7) / 8, height / 2, height / 2);
        context.drawImage(picture, 0, (height - picture.height) / 2);
      }),
    ),
};

/** What players collect in an event, the picture behind its boxes, and the one in the list of events. */
export const eventPictures = {
  itemPicture: (file: File) =>
    withPicture(file, (picture) =>
      draw("eventItem", (context, width, height) => {
        const content = contentOf(picture);
        const scale = ITEM_SIZE / Math.max(content.width, content.height);
        const [drawnWidth, drawnHeight] = [content.width * scale, content.height * scale];
        context.imageSmoothingQuality = "high";
        context.drawImage(
          picture,
          content.left,
          content.top,
          content.width,
          content.height,
          (width - drawnWidth) / 2,
          (height - drawnHeight) / 2,
          drawnWidth,
          drawnHeight,
        );
      }),
    ),
  background: (file: File) =>
    withPicture(file, (picture) => draw("eventBackground", (context) => fill(context, picture))),
  banner: (file: File) =>
    withPicture(file, (picture) => draw("eventBanner", (context) => fill(context, picture))),
};

/** Draws cards like a hand of cards, with how many the pack has. */
const drawPack = (cards: ReadonlyArray<ImageBitmap>, label: string) =>
  draw("shopPack", (context, width, height) => {
    context.imageSmoothingQuality = "high";
    const [cardWidth, cardHeight] = [100, 140];
    for (const [index, card] of cards.entries()) {
      const place = index - (cards.length - 1) / 2;
      context.save();
      context.translate(width / 2 + place * 48, height / 2 - 8 + Math.abs(place) * 8);
      context.rotate(place * 0.16);
      context.shadowColor = "rgb(0 0 0 / 50%)";
      context.shadowBlur = 10;
      context.drawImage(card, -cardWidth / 2, -cardHeight / 2, cardWidth, cardHeight);
      context.restore();
    }
    context.font = `700 17px ${FONT}`;
    const labelWidth = context.measureText(label).width + 28;
    context.fillStyle = "white";
    context.beginPath();
    context.roundRect((width - labelWidth) / 2, height - 38, labelWidth, 30, 15);
    context.fill();
    context.fillStyle = "black";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(label, width / 2, height - 22);
  });

/** The colours of a card, too blurred to recognise and dark enough for white text. */
const drawBackdrop = (card: ImageBitmap) => {
  const tiny = document.createElement("canvas");
  tiny.width = 4;
  tiny.height = 8;
  tiny.getContext("2d")?.drawImage(card, 0, 0, tiny.width, tiny.height);
  return draw("shopBackdrop", (context, width, height) => {
    context.imageSmoothingQuality = "high";
    context.drawImage(tiny, 0, 0, width, height);
    context.fillStyle = "rgb(0 0 0 / 40%)";
    context.fillRect(0, 0, width, height);
  });
};

/** As many as fit next to each other. The original offers had eleven in two rows. */
const FACES_IN_ROW = 6;

/** What the shop shows for an offer: its first wallpaper, with the faces of its profile pictures in front. */
export const bundlePicture = async (
  wallpaper: string | undefined,
  faces: ReadonlyArray<string>,
): Promise<File> => {
  const load = async (address: string) => createImageBitmap(await (await fetch(address)).blob());
  const behind = wallpaper === undefined ? undefined : await load(wallpaper);
  const shown = await Promise.all(faces.slice(0, 2 * FACES_IN_ROW).map(load));
  return draw("shopPack", (context, width, height) => {
    context.imageSmoothingQuality = "high";
    if (behind !== undefined) {
      context.save();
      context.beginPath();
      context.roundRect(0, 0, width, height, 12);
      context.clip();
      fill(context, behind);
      context.restore();
    }
    const inRow = shown.length > FACES_IN_ROW ? Math.ceil(shown.length / 2) : shown.length;
    const size = Math.min(90, (width - 10) / (inRow * 0.82 + 0.18));
    const rows = Math.ceil(shown.length / Math.max(inRow, 1));
    for (const [index, face] of shown.entries()) {
      const row = Math.floor(index / inRow);
      const inThisRow = Math.min(inRow, shown.length - row * inRow);
      const left = width / 2 + ((index % inRow) - (inThisRow - 1) / 2) * size * 0.82 - size / 2;
      const top = height / 2 + (row - rows / 2) * size * 0.9;
      context.drawImage(face, left, top, size, size);
    }
  });
};

/** The lower part of a banner with a name, in pixels. The banner of an event fills the rest from side to side. */
const NEWS_NAME = 44;
/** Where the name is in it. The lobby shows a row of dots below, one for each banner. */
const NEWS_NAME_MIDDLE = 15;

/** A banner for the lobby with a name on it, below the picture that the event has in the list of events. */
export const newsPicture = async (name: string, banner: string | null): Promise<File> => {
  await document.fonts.load(`700 34px ${FONT}`, name);
  if (banner === null) return draw("newsBanner", (context) => drawTitle(context, name, 34));
  return withPicture(await (await fetch(banner)).blob(), (picture) =>
    draw("newsBanner", (context, width, height) => {
      const top = height - NEWS_NAME;
      stretchEdge(context, picture, (picture.height * 7) / 8, 0, height);
      context.fillStyle = "rgb(0 0 0 / 55%)";
      context.fillRect(0, top, width, NEWS_NAME);
      const shown = (picture.height * width) / picture.width;
      context.drawImage(picture, 0, (top - shown) / 2, width, shown);
      fitFont(context, name, "700", 22, width - 20);
      context.fillStyle = "white";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(name, width / 2, top + NEWS_NAME_MIDDLE);
    }),
  );
};

/** What the shop shows for the premium side of a star pass, made of its best reward. */
export const passShopPicture = async (preview: string) => {
  const response = await fetch(preview);
  return uploadedPictures.shopPack(new File([await response.blob()], "preview.png"));
};

/** What the shop shows for a theme that was never sold before, made of its first cards. */
export const shopPictures = async (addresses: ReadonlyArray<string>) => {
  const cards = await Promise.all(
    addresses.slice(0, 3).map(async (address) => {
      const response = await fetch(address);
      return createImageBitmap(await response.blob());
    }),
  );
  const [first] = cards;
  if (first === undefined) throw new Error("the theme has no cards");
  await document.fonts.load(`700 17px ${FONT}`);
  const [ten, one, backdrop] = await Promise.all([
    drawPack(cards, "10 cards"),
    drawPack([first], "1 card"),
    drawBackdrop(first),
  ]);
  return { ten, one, backdrop };
};

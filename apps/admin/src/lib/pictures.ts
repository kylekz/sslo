import { PICTURE_SIZES, type PictureKind } from "@sslo/content/customThemes";

/** Draws a picture in one of the exact sizes the game needs. */
const draw = async (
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

/** Fills the card with a picture, and cuts off what sticks out on two sides. */
const cover = (kind: PictureKind, picture: ImageBitmap) =>
  draw(kind, (context, width, height) => {
    const scale = Math.max(width / picture.width, height / picture.height);
    const [drawnWidth, drawnHeight] = [picture.width * scale, picture.height * scale];
    context.imageSmoothingQuality = "high";
    context.drawImage(
      picture,
      (width - drawnWidth) / 2,
      (height - drawnHeight) / 2,
      drawnWidth,
      drawnHeight,
    );
  });

export const cardPictures = async (file: File) => {
  const picture = await createImageBitmap(file);
  const [small, large] = await Promise.all([
    cover("smallCard", picture),
    cover("largeCard", picture),
  ]);
  picture.close();
  return { small, large };
};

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

/** The game shows theme names as pictures. These look like the original ones: white, with a soft edge. */
export const namePictures = async (name: string) => {
  await document.fonts.load(`700 28px ${FONT}`, name);
  const [smallName, largeName] = await Promise.all([
    draw("smallName", (context, width, height) => {
      fitFont(context, name, "italic 600", 16, width - 6);
      context.fillStyle = "white";
      context.shadowColor = "black";
      context.shadowBlur = 3;
      context.textAlign = "right";
      context.textBaseline = "middle";
      context.fillText(name, width - 3, height / 2);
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

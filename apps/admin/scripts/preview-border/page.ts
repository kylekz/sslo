import { CARD, edgePictures, loadLetters, samplesOf } from "@/lib/edges";
import { cardPictures, prismPictures, withPicture } from "@/lib/pictures";
import { GRADE_LETTERS } from "@sslo/content/catalog";
import { PICTURE_SIZES } from "@sslo/content/pictures";
import { Schema } from "effect";
import { Setup } from "./setup";

/** Everything is shown larger than in the game, to see details on a sharp screen. */
const SCALE = 1.5;
const GAP = 20;

const load = async (address: string) => new File([await (await fetch(address)).blob()], "picture");

type Look = {
  readonly kind: keyof typeof CARD;
  readonly photo: File;
  readonly edge: File;
  readonly name: string;
};

/** Stacks a card like the game does. The emblem and the name are only stand-ins at about the right place. */
const paintCard = async (context: CanvasRenderingContext2D, { kind, photo, edge, name }: Look) => {
  const { x, y, width, height } = CARD[kind];
  await withPicture(photo, async (picture) => context.drawImage(picture, x, y, width, height));
  await withPicture(edge, async (picture) => context.drawImage(picture, 0, 0));
  context.fillStyle = "rgb(20 20 25)";
  context.beginPath();
  context.arc(x + width * 0.84, y + width * 0.16, width * 0.1, 0, 2 * Math.PI);
  context.fill();
  context.fillStyle = "white";
  context.font = `600 ${width * 0.085}px sans-serif`;
  context.textAlign = "right";
  context.fillText(name, x + width * 0.94, y + height * 0.94);
};

/** Of 255. The rim of a fainter glow cannot be seen. */
const VISIBLE = 8;

/** Whatever reaches the edge of the picture ends in a straight line there. */
const findCutOff = (border: ImageBitmap) => {
  const { width, height } = border;
  const context = new OffscreenCanvas(width, height).getContext("2d");
  if (context === null) throw new Error("this browser cannot draw");
  context.drawImage(border, 0, 0);
  const sides = {
    top: [0, 0, width, 1],
    right: [width - 1, 0, 1, height],
    bottom: [0, height - 1, width, 1],
    left: [0, 0, 1, height],
  } satisfies Record<string, readonly [x: number, y: number, across: number, down: number]>;
  return Object.entries(sides).flatMap(([side, [x, y, across, down]]) =>
    context
      .getImageData(x, y, across, down)
      .data.some((value, index) => index % 4 === 3 && value > VISIBLE)
      ? [side]
      : [],
  );
};

const drawPreview = async () => {
  const setup = Schema.decodeUnknownSync(Setup)(await (await fetch("/setup")).json());
  const letters = await loadLetters(samplesOf(setup.edges));
  const { largeEdge, smallEdge } = PICTURE_SIZES;
  const canvas = document.createElement("canvas");
  canvas.width = (largeEdge.width * SCALE + GAP) * setup.photos.length + GAP;
  canvas.height = (largeEdge.height * 2 + smallEdge.height) * SCALE + GAP * 4;
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("this browser cannot draw");
  context.imageSmoothingQuality = "high";
  context.fillStyle = "rgb(52 57 68)";
  context.fillRect(0, 0, canvas.width, canvas.height);

  await withPicture(await load("/border.png"), async (border) => {
    const cutOff = findCutOff(border);
    if (cutOff.length > 0)
      await fetch("/warning", {
        method: "POST",
        body: `The border touches the edge of the picture, and is cut off there: ${cutOff.join(", ")}`,
      });
    for (const [column, { name, picture }] of setup.photos.entries()) {
      const photo = await load(picture);
      const [normal, prism] = [await cardPictures(photo), await prismPictures(photo)];
      // The best grades are above and the lowest below, so that few cards show all five
      const best = GRADE_LETTERS.toReversed()[column % GRADE_LETTERS.length] ?? "R";
      const lowest = GRADE_LETTERS[column % GRADE_LETTERS.length] ?? "C";
      const large = (await edgePictures(border, best, letters)).Large;
      const small = (await edgePictures(border, lowest, letters)).Small;
      const looks: ReadonlyArray<Look> = [
        { kind: "largeEdge", photo: normal.large, edge: large, name },
        { kind: "largeEdge", photo: prism.large, edge: large, name },
        { kind: "smallEdge", photo: normal.small, edge: small, name },
      ];
      for (const [row, look] of looks.entries()) {
        const left = GAP + column * (largeEdge.width * SCALE + GAP);
        const top = GAP + row * (largeEdge.height * SCALE + GAP);
        context.setTransform(SCALE, 0, 0, SCALE, left, top);
        await paintCard(context, look);
      }
    }
  });
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
};

try {
  await fetch("/preview", { method: "POST", body: await drawPreview() });
} catch (cause) {
  await fetch("/failure", { method: "POST", body: String(cause) });
}

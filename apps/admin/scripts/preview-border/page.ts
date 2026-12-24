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

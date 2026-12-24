import { formOf } from "@/lib/forms";
import { $uploadPicture } from "@/lib/functions/missions";
import { uploadedPictures } from "@/lib/pictures";

export type UploadedKind = keyof typeof uploadedPictures;

/** Draws a picture in its final size and keeps it. Returns its path, or null if the game could not show it. */
export const uploadPicture = async (kind: UploadedKind, file: File) =>
  $uploadPicture({ data: formOf({ kind, file: await uploadedPictures[kind](file) }) });

/** Makes the picture that the window behind the button "Event" needs from a banner. Undefined if that did not work. */
export const uploadEventPicture = async (address: string): Promise<string | undefined> => {
  const banner = new File([await (await fetch(address)).blob()], "banner.png");
  return (await uploadPicture("newsEvent", banner)) ?? undefined;
};

/** Keeps a banner for an event in both sizes. Undefined if that did not work. */
export const uploadNews = async (banner: File) => {
  const picture = await uploadPicture("newsBanner", banner);
  const eventPicture = await uploadPicture("newsEvent", banner);
  return picture === null || eventPicture === null ? undefined : { picture, eventPicture };
};

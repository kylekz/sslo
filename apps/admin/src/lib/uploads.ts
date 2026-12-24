import { formOf } from "@/lib/forms";
import { $uploadPicture } from "@/lib/functions/missions";
import { uploadedPictures } from "@/lib/pictures";

export type UploadedKind = keyof typeof uploadedPictures;

/** Draws a picture in its final size and keeps it. Returns its path, or null if the game could not show it. */
export const uploadPicture = async (kind: UploadedKind, file: File) =>
  $uploadPicture({ data: formOf({ kind, file: await uploadedPictures[kind](file) }) });

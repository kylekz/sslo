import { englishPath } from "@sslo/content/pictures";

/** The panel's own address of a picture. */
export const addressOf = (path: string): string => encodeURI(`/pictures${path}`);

/** The game adds its language to the names of banners. This is the one that players in English see. */
export const englishAddressOf = (path: string): string => addressOf(englishPath(path));

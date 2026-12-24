/** The game copies pictures into slots of these sizes, and may crash on any other. */
export const PICTURE_SIZES = {
  smallCard: { width: 85, height: 120 },
  largeCard: { width: 226, height: 318 },
  smallName: { width: 149, height: 22 },
  largeName: { width: 233, height: 45 },
  smallEdge: { width: 116, height: 156 },
  largeEdge: { width: 270, height: 360 },
  lettering: { width: 150, height: 27 },
  portrait: { width: 122, height: 122 },
  emblem: { width: 86, height: 86 },
  cover: { width: 480, height: 264 },
  background: { width: 1024, height: 1024 },
  album: { width: 256, height: 256 },
  shopPack: { width: 230, height: 200 },
  shopBackdrop: { width: 236, height: 478 },
  eventItem: { width: 140, height: 140 },
  eventBackground: { width: 1100, height: 590 },
  eventBanner: { width: 1136, height: 260 },
  eventBackdrop: { width: 1136, height: 640 },
  eventTab: { width: 1136, height: 1134 },
  passPreview: { width: 190, height: 201 },
  smallWallpaper: { width: 226, height: 226 },
  largeWallpaper: { width: 1024, height: 1024 },
  profilePicture: { width: 122, height: 122 },
  handwriting: { width: 330, height: 72 },
  artistPack: { width: 236, height: 236 },
  artistPackDetails: { width: 474, height: 424 },
  newsBanner: { width: 330, height: 120 },
  newsEvent: { width: 330, height: 240 },
} as const;
export type PictureKind = keyof typeof PICTURE_SIZES;

/** The game asks for card edges in these sizes, by adding one to the path. */
export const EDGE_SIZES = ["Large", "Small", "Collection"] as const;
export type EdgeSize = (typeof EDGE_SIZES)[number];

/** Where an uploaded picture is, below the address the game downloads its files from. */
export const uploadPath = (name: string): string => `/custom/${name}.png`;

export const edgePath = (path: string, size: EdgeSize): string =>
  path.replace(/\.png$/, `_${size}.png`);

/** The game adds its language to the names of some pictures. The original ones only exist with it. */
export const englishPath = (path: string): string => path.replace(/\.png$/i, "_enUS.png");

/** Uploads are the same in all languages. */
export const uploadName = (path: string): string | undefined =>
  /^\/custom\/([0-9a-f]{64}(?:_(?:Large|Small|Collection))?)(?:_enUS|_koKR)?\.png$/.exec(path)?.[1];

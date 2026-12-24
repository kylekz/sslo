import {
  type CardDesign,
  type GameCatalog,
  type Member,
  type Song,
  SONG_CODES,
} from "@sslo/content/catalog";
import { type GameContent, ORIGINAL_CONTENT } from "@sslo/content/GameContent";
import { Database } from "@sslo/database/Database";
import { contentRevisions } from "@sslo/database/schema";
import { DateTime, Effect } from "effect";

const NAMES = [
  "HeeJin",
  "HyunJin",
  "HaSeul",
  "YeoJin",
  "ViVi",
  "Kim Lip",
  "JinSoul",
  "Choerry",
  "Yves",
  "Go Won",
  "Olivia Hye",
];

const design = (code: number, member: number, isPrism: boolean): CardDesign => ({
  code,
  member,
  isPrism,
  small: `/s_${code}.png`,
  large: `/l_${code}.png`,
});

export const member = (code: number, artist: number): Member => ({
  code,
  artist,
  lettering: `/lettering_${artist}.png`,
  portrait: `/portrait_${code}.png`,
  smallPlaceholder: `/empty_s_${code}.png`,
  largePlaceholder: `/empty_l_${code}.png`,
});

const theme = (code: number, name: string) => ({
  code,
  name,
  group: 1001,
  edges: 0,
  smallName: `/name_s_${code}.png`,
  largeName: `/name_l_${code}.png`,
});

const NOTHING_FOR_THE_SHOP = {
  tenOffer: null,
  oneOffer: null,
  tenPicture: null,
  onePicture: null,
  backdrop: null,
};

/** The same cards as in CatalogTest, the way the server copies them from the game's files. */
export const ORIGINAL_CATALOG: GameCatalog = {
  artists: NAMES.map((name, index) => ({
    code: index + 1,
    name,
    birthday: "2000-10-19",
    debutedOn: "2016-10-05",
    debutAlbum: name,
  })),
  groups: [
    {
      code: 1001,
      name: "[+ +]",
      emblem: "/emblem.png",
      cover: "/cover.png",
      background: "/background.png",
      album: null,
      members: NAMES.map((_, index) => member(index + 1, index + 1)),
    },
  ],
  edges: [
    {
      code: 0,
      name: "Basic",
      pictures: { C: "/c.png", B: "/b.png", A: "/a.png", S: "/s.png", R: "/r.png" },
    },
  ],
  releases: [
    {
      ...NOTHING_FOR_THE_SHOP,
      id: 1001,
      isLimited: false,
      releasedAt: null,
      themes: [
        {
          ...theme(1001, "Hi High"),
          cards: NAMES.flatMap((_, index) => [
            design(1001 + index, index + 1, false),
            design(1101 + index, index + 1, true),
          ]),
        },
      ],
    },
    {
      ...NOTHING_FOR_THE_SHOP,
      id: 1002,
      isLimited: false,
      releasedAt: null,
      themes: [
        {
          ...theme(1002, "favOriTe"),
          cards: NAMES.map((_, index) => design(1201 + index, index + 1, false)),
        },
      ],
    },
    {
      ...NOTHING_FOR_THE_SHOP,
      id: 1003,
      isLimited: true,
      releasedAt: 0,
      themes: [{ ...theme(1003, "HEAT"), cards: [design(1301, 1, false)] }],
    },
    {
      ...NOTHING_FOR_THE_SHOP,
      id: 7002,
      isLimited: true,
      tenOffer: 1387,
      oneOffer: 1388,
      releasedAt: 0,
      themes: [7002, 7003].map((code, index) => ({
        ...theme(code, `Theme ${code}`),
        cards: [design(7201 + index * 100, 1, false), design(7202 + index * 100, 1, true)],
      })),
    },
  ],
  songs: [{ code: 1, name: "Hi High", group: 1001, isHidden: false, details: null }],
};

/** Publishes the original game, as the server does when it starts for the first time. */
export const publishOriginal = Effect.gen(function* () {
  const { db } = yield* Database;
  yield* db
    .insert(contentRevisions)
    .values({ content: ORIGINAL_CONTENT, catalog: ORIGINAL_CATALOG, publishedAt: new Date(0) });
});

/** Publishes something now. Returns the number of the publication. */
export const publish = Effect.fnUntraced(function* (
  content: GameContent,
  catalog: GameCatalog = ORIGINAL_CATALOG,
) {
  const { db } = yield* Database;
  const publishedAt = DateTime.toDateUtc(yield* DateTime.now);
  const [revision] = yield* db
    .insert(contentRevisions)
    .values({ content, catalog, publishedAt })
    .returning({ id: contentRevisions.id });
  return revision?.id ?? (yield* Effect.die("insert returned nothing"));
});

/** A song from the panel, with ten notes on easy. */
export const GODDESS = {
  code: SONG_CODES.first,
  name: "Goddess",
  group: 1001,
  isHidden: false,
  details: {
    trackNumber: 4,
    releasedOn: "2025-06-13",
    genre: 0,
    audio: "/custom/audio.ogg",
    preview: "/custom/preview.ogg",
    easy: "/custom/easy.seq",
    normal: "/custom/normal.seq",
    hard: "/custom/hard.seq",
    seconds: 60,
    easyNotes: 10,
    normalNotes: 349,
    hardNotes: 616,
  },
} satisfies Song;

import { type GameCatalog, memberNames } from "@sslo/content/catalog";
import type { ProfileSet } from "@sslo/content/storeItems";
import type { Publication } from "./missionNumbers.ts";
import {
  type AddressOf,
  byCode,
  change,
  type EditsAndTexts,
  type Put,
  putRows,
  textCode,
} from "./tables.ts";

/** Between the sets of an album. The newest original one has 3,000, and the game stores it in 16 bits. */
const FIRST_NEW_PLACE = 10_000;

/** Puts sets of profile pictures into the game's table. The original ones keep their rows until something changes. */
export const profileEdits = (
  original: GameCatalog,
  { catalog }: Publication,
  addressOf: AddressOf,
): EditsAndTexts => {
  const originals = byCode(original.profileSets);
  const originalPictures = byCode(original.profileSets.flatMap(({ pictures }) => pictures));
  const artists = byCode(catalog.artists);
  const names = new Map(catalog.groups.flatMap((group) => [...memberNames(group, artists)]));
  const inBundles = new Set(
    catalog.bundles.flatMap(({ contents }) =>
      contents.flatMap((prize) => (prize.kind === "profile_set" ? [prize.code] : [])),
    ),
  );
  /** The game lists pictures that a player has already by their name, and the original ones have none. */
  const isNamed = ({ code }: ProfileSet) => !originals.has(code) || inBundles.has(code);

  const newSets = catalog.profileSets.filter(({ code }) => !originals.has(code));
  const pictures = catalog.profileSets.flatMap((set) =>
    set.pictures.map((picture) => ({ ...picture, set })),
  );
  return {
    edits: [
      {
        table: "prd",
        edit: putRows(
          pictures.map(({ code, member, picture, set }): readonly [number, Put] => [
            code,
            (row) => {
              const columns = {
                ...(isNamed(set) && { name: textCode("profilePicture", code) }),
                ...(originalPictures.get(code)?.picture !== picture && {
                  profileImage: addressOf(picture),
                }),
              };
              return row === undefined
                ? {
                    ...columns,
                    code,
                    groupID: set.group,
                    artistID: member,
                    eventType: set.code,
                    orderIndex: FIRST_NEW_PLACE + newSets.indexOf(set),
                    purchase: 0,
                    profileType: 0,
                    price: 0,
                    paymentType: null,
                    eventCode: null,
                    startAt: null,
                    endAt: null,
                    analyticsData: `${set.name}_${names.get(member)}`,
                  }
                : change(row, columns);
            },
          ]),
        ),
      },
    ],
    texts: pictures
      .filter(({ set }) => isNamed(set))
      .map(({ code, member, set }) => ({
        code: textCode("profilePicture", code),
        text: `${set.name}: ${names.get(member)}`,
      })),
  };
};

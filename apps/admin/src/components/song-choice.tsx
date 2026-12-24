import { Choice } from "@/components/choice";
import type { MissionOptions, TodaysSongs } from "@/lib/missions";
import type { SongScope } from "@sslo/content/missions";

const keyOf = (scope: SongScope | TodaysSongs): string => {
  switch (scope.kind) {
    case "group":
      return `group ${scope.group}`;
    case "song":
      return `song ${scope.song}`;
    default:
      return scope.kind;
  }
};

/** Any song, those of an album, or one of them. */
export function SongChoice<Today extends TodaysSongs = never>({
  scope,
  options: { songs, groups },
  more = [],
  onChange,
}: {
  scope: SongScope | NoInfer<Today>;
  options: Pick<MissionOptions, "songs" | "groups">;
  more?: ReadonlyArray<{ readonly scope: Today; readonly label: string }>;
  onChange: (scope: SongScope | NoInfer<Today>) => void;
}) {
  type Option = { readonly scope: SongScope | Today; readonly label: string };
  const first: ReadonlyArray<Option> = [{ scope: { kind: "any" }, label: "Any song" }, ...more];
  const sections: ReadonlyArray<{ label: string; options: ReadonlyArray<Option> }> = [
    {
      label: "All songs of an album",
      options: groups.map(({ code, name }) => ({
        scope: { kind: "group", group: code },
        label: name,
      })),
    },
    ...groups.map(({ code, name }) => ({
      label: name,
      options: songs
        .filter(({ group }) => group === code)
        .map((song): Option => ({ scope: { kind: "song", song: song.code }, label: song.name })),
    })),
  ];
  const choicesOf = (some: ReadonlyArray<Option>) =>
    some.map((option) => ({ value: keyOf(option.scope), label: option.label }));
  return (
    <Choice
      label="Song"
      value={keyOf(scope)}
      choices={choicesOf(first)}
      sections={sections.map((section) => ({
        label: section.label,
        choices: choicesOf(section.options),
      }))}
      onChange={(key) => {
        const chosen = [...first, ...sections.flatMap((section) => section.options)].find(
          (option) => keyOf(option.scope) === key,
        );
        if (chosen !== undefined) onChange(chosen.scope);
      }}
    />
  );
}

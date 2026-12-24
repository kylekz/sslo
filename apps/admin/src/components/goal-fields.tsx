import { Choice } from "@/components/choice";
import { NumberField } from "@/components/number-field";
import { SwitchField } from "@/components/switch-field";
import {
  type AnyGoal,
  GOAL_KINDS,
  kindOf,
  type MissionOptions,
  type MissionPlace,
} from "@/lib/missions";
import { GRADE_LETTERS } from "@sslo/content/grades";
import type { CardScope } from "@sslo/content/missions";

type SongGoal = Extract<AnyGoal, { kind: "songs" }>;
type SongScope = SongGoal["songs"];

const ANY = "any";
const ALL = 0;

const songKey = (scope: SongScope): string => {
  switch (scope.kind) {
    case "group":
      return `group ${scope.group}`;
    case "song":
      return `song ${scope.song}`;
    default:
      return scope.kind;
  }
};

const cardKey = (scope: CardScope): string => {
  switch (scope.kind) {
    case "any":
      return ANY;
    case "artist":
      return `artist ${scope.artist}`;
    case "group":
      return `group ${scope.group}`;
    case "theme":
      return `theme ${scope.theme}`;
  }
};

const DIFFICULTIES = [
  { value: ANY, label: "Any", difficulty: null },
  { value: "easy", label: "Easy", difficulty: 0 },
  { value: "normal", label: "Normal", difficulty: 1 },
  { value: "hard", label: "Hard", difficulty: 2 },
] as const;

const GRADES = ([0, 1, 2, 3, 4] as const).map((grade) => ({
  value: grade,
  label:
    grade === 0 ? "Any" : grade === 4 ? GRADE_LETTERS[grade] : `${GRADE_LETTERS[grade]} or better`,
}));

/** What a player has to do, and how often. */
export function GoalFields({
  goal,
  place,
  options,
  onChange,
}: {
  goal: AnyGoal;
  place: MissionPlace;
  options: MissionOptions;
  onChange: (goal: AnyGoal) => void;
}) {
  const kinds = GOAL_KINDS[place];
  return (
    <>
      <Choice
        label="What to do"
        value={kindOf(goal)}
        choices={kinds.map((kind) => ({ value: kindOf(kind.goal), label: kind.label }))}
        onChange={(chosen) => {
          const kind = kinds.find((candidate) => kindOf(candidate.goal) === chosen);
          if (kind !== undefined) onChange(kind.goal);
        }}
      />
      <Details goal={goal} place={place} options={options} onChange={onChange} />
    </>
  );
}

function Details({
  goal,
  place,
  options,
  onChange,
}: {
  goal: AnyGoal;
  place: MissionPlace;
  options: MissionOptions;
  onChange: (goal: AnyGoal) => void;
}) {
  switch (goal.kind) {
    case "songs":
      return <SongFields goal={goal} place={place} options={options} onChange={onChange} />;
    case "cards":
      return <CardFields goal={goal} options={options} onChange={onChange} />;
    case "power_ups":
      return (
        <div className="grid gap-4 sm:grid-cols-2">
          <Choice
            label="Cards of"
            value={goal.group ?? ALL}
            choices={[
              { value: ALL, label: "Any album" },
              ...options.groups.map(({ code, name }) => ({ value: code, label: name })),
            ]}
            onChange={(group) => onChange({ ...goal, group: group === ALL ? null : group })}
          />
          <Choice
            label="Grade"
            value={goal.grade}
            choices={GRADES}
            onChange={(grade) => onChange({ ...goal, grade })}
          />
          <NumberField
            label="How often"
            unit="times"
            description="Each card that is used up is one."
            min={1}
            max={100_000}
            value={goal.count}
            onChange={(count) => onChange({ ...goal, count })}
          />
          <SwitchField
            label="Only the ones that work"
            isOn={goal.isSuccess}
            onChange={(isSuccess) => onChange({ ...goal, isSuccess })}
          />
        </div>
      );
    case "purchases":
      return (
        <NumberField
          label="How many"
          unit="cards"
          description="A pack of 10 counts as 10."
          min={1}
          max={100_000}
          value={goal.count}
          onChange={(count) => onChange({ ...goal, count })}
        />
      );
    case "attendance":
    case "daily_sets":
      return (
        <NumberField
          label="How often"
          unit="days"
          min={1}
          max={100_000}
          value={goal.count}
          onChange={(count) => onChange({ ...goal, count })}
        />
      );
    case "missions": {
      if (!("of" in goal))
        return (
          <NumberField
            label="How many"
            unit="missions"
            min={1}
            max={100_000}
            value={goal.count}
            onChange={(count) => onChange({ ...goal, count })}
          />
        );
      const isAll = goal.count === "all";
      return (
        <div className="grid gap-4 sm:grid-cols-2">
          <SwitchField
            label="All of them"
            isOn={isAll}
            onChange={(all) => onChange({ ...goal, count: all ? "all" : 1 })}
          />
          {goal.count !== "all" && (
            <NumberField
              label="How many"
              unit="missions"
              min={1}
              max={100_000}
              value={goal.count}
              onChange={(count) => onChange({ ...goal, count })}
            />
          )}
        </div>
      );
    }
  }
}

function SongFields({
  goal,
  place,
  options: { songs, groups },
  onChange,
}: {
  goal: SongGoal;
  place: MissionPlace;
  options: MissionOptions;
  onChange: (goal: SongGoal) => void;
}) {
  const scopes: ReadonlyArray<{ readonly scope: SongScope; readonly label: string }> = [
    { scope: { kind: "any" }, label: "Any song" },
    ...(place === "daily"
      ? ([
          { scope: { kind: "group_of_the_day" }, label: "Any song of today’s album" },
          { scope: { kind: "song_of_the_day" }, label: "Today’s song" },
        ] as const)
      : []),
  ];
  const albums = groups.map(({ code, name }) => ({
    scope: { kind: "group", group: code } as const,
    label: name,
  }));
  const single = groups.map(({ code, name }) => ({
    label: name,
    choices: songs
      .filter(({ group }) => group === code)
      .map((song) => ({ scope: { kind: "song", song: song.code } as const, label: song.name })),
  }));
  const all = [...scopes, ...albums, ...single.flatMap(({ choices }) => choices)];
  const choicesOf = (some: typeof scopes) =>
    some.map(({ scope, label }) => ({ value: songKey(scope), label }));
  /** An empty field sets no limit. */
  const limit = (name: "maxMisses" | "maxGoods" | "minSuperPerfects" | "minScore") => ({
    isOptional: true,
    placeholder: "No limit",
    value: goal[name] ?? Number.NaN,
    onChange: (value: number) => onChange({ ...goal, [name]: Number.isNaN(value) ? null : value }),
  });

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Choice
        label="Song"
        value={songKey(goal.songs)}
        choices={choicesOf(scopes)}
        sections={[
          { label: "All songs of an album", choices: choicesOf(albums) },
          ...single.map(({ label, choices }) => ({ label, choices: choicesOf(choices) })),
        ]}
        onChange={(key) => {
          const chosen = all.find(({ scope }) => songKey(scope) === key);
          if (chosen !== undefined) onChange({ ...goal, songs: chosen.scope });
        }}
      />
      <Choice
        label="Difficulty"
        value={DIFFICULTIES.find(({ difficulty }) => difficulty === goal.difficulty)?.value ?? ANY}
        choices={DIFFICULTIES}
        onChange={(value) =>
          onChange({
            ...goal,
            difficulty: DIFFICULTIES.find((choice) => choice.value === value)?.difficulty ?? null,
          })
        }
      />
      <NumberField
        label="How often"
        unit={goal.isDistinct ? "songs" : "times"}
        min={1}
        max={100_000}
        value={goal.count}
        onChange={(count) => onChange({ ...goal, count })}
      />
      <NumberField
        label="Score"
        unit="points or more"
        min={1}
        max={100_000_000}
        {...limit("minScore")}
      />
      <NumberField
        label="Misses"
        unit="or fewer"
        description="0 is what the game calls 3 stars."
        max={10_000}
        {...limit("maxMisses")}
      />
      <NumberField label="Goods" unit="or fewer" max={10_000} {...limit("maxGoods")} />
      <NumberField
        label="Super perfects"
        unit="or more"
        min={1}
        max={10_000}
        {...limit("minSuperPerfects")}
      />
      <div className="flex flex-col gap-4">
        <SwitchField
          label="Only with a full combo"
          isOn={goal.isFullCombo}
          onChange={(isFullCombo) => onChange({ ...goal, isFullCombo })}
        />
        <SwitchField
          label="Each song only counts once"
          isOn={goal.isDistinct}
          onChange={(isDistinct) => onChange({ ...goal, isDistinct })}
        />
      </div>
    </div>
  );
}

function CardFields({
  goal,
  options: { themes, groups, artists },
  onChange,
}: {
  goal: Extract<AnyGoal, { kind: "cards" }>;
  options: MissionOptions;
  onChange: (goal: AnyGoal) => void;
}) {
  const { cards } = goal;
  const sections = [
    {
      label: "Themes",
      choices: themes.map(({ code, name }) => ({
        scope: { kind: "theme", theme: code, member: null } as const,
        label: name,
      })),
    },
    {
      label: "Albums",
      choices: groups.map(({ code, name }) => ({
        scope: { kind: "group", group: code, member: null } as const,
        label: name,
      })),
    },
    {
      label: "Artists, in all albums",
      choices: artists.map(({ code, name }) => ({
        scope: { kind: "artist", artist: code } as const,
        label: name,
      })),
    },
  ] satisfies ReadonlyArray<{
    label: string;
    choices: ReadonlyArray<{ scope: CardScope; label: string }>;
  }>;
  const theme =
    cards.kind === "theme" ? themes.find(({ code }) => code === cards.theme) : undefined;
  const album = cards.kind === "group" ? cards.group : theme?.group;
  const members = (groups.find(({ code }) => code === album)?.members ?? []).filter(
    ({ code }) => theme === undefined || theme.members.includes(code),
  );

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Choice
        label="Cards from"
        value={cardKey(cards)}
        choices={[{ value: ANY, label: "Anywhere" }]}
        sections={sections.map(({ label, choices }) => ({
          label,
          choices: choices.map((choice) => ({ value: cardKey(choice.scope), label: choice.label })),
        }))}
        onChange={(key) => {
          const chosen = sections
            .flatMap(({ choices }): ReadonlyArray<{ readonly scope: CardScope }> => choices)
            .find(({ scope }) => cardKey(scope) === key);
          onChange({ ...goal, cards: chosen?.scope ?? { kind: "any" } });
        }}
      >
        Players can only get cards of a limited theme while it is on sale.
      </Choice>
      {(cards.kind === "theme" || cards.kind === "group") && (
        <Choice
          label="Of"
          value={cards.member ?? ALL}
          choices={[
            { value: ALL, label: "Any member" },
            ...members.map(({ code, name }) => ({ value: code, label: name })),
          ]}
          onChange={(member) =>
            onChange({ ...goal, cards: { ...cards, member: member === ALL ? null : member } })
          }
        />
      )}
      <Choice
        label="Grade"
        value={goal.grade}
        choices={GRADES}
        onChange={(grade) => onChange({ ...goal, grade })}
      />
      <NumberField
        label="How many"
        unit="cards"
        min={1}
        max={100_000}
        value={goal.count}
        onChange={(count) => onChange({ ...goal, count })}
      />
      <div className="flex flex-col gap-4">
        <SwitchField
          label="Only prism cards"
          isOn={goal.isPrism}
          onChange={(isPrism) => onChange({ ...goal, isPrism })}
        />
        <SwitchField
          label="Cards from merging two others count"
          isOn={goal.includesUpgrades}
          onChange={(includesUpgrades) => onChange({ ...goal, includesUpgrades })}
        />
        <SwitchField
          label="Each card only counts once"
          isOn={goal.isDistinct}
          onChange={(isDistinct) => onChange({ ...goal, isDistinct })}
        />
      </div>
    </div>
  );
}

import { Choice } from "@/components/choice";
import { NumberField } from "@/components/number-field";
import { SwitchField } from "@/components/switch-field";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FieldLegend, FieldSet } from "@/components/ui/field";
import { prizeNames, type PrizeOptions } from "@/lib/describe";
import { newPrizes } from "@/lib/new-prizes";
import { prizeOptionsQuery } from "@/lib/queries/content";
import { MOST_PRIZES } from "@sslo/content/adminActions";
import { GRADE_LETTERS } from "@sslo/content/catalog";
import {
  type CardPool,
  describePrize,
  PACK_KINDS,
  PACK_SIZES,
  POWER_UPS,
  type Prize,
} from "@sslo/content/prizes";
import { GIFT_SELECTORS, SELECTORS } from "@sslo/content/selectors";
import { useSuspenseQuery } from "@tanstack/react-query";

const REGULAR: CardPool = { kind: "regular" };

const NO_NAMES = { themes: [], groups: [], artists: [], backgrounds: [], profileSets: [] };

/** Such as "1 R prism card from limited themes". None of them is about a certain theme or artist. */
const describeSelector = (code: number): string => {
  const selector = SELECTORS.get(code);
  return selector === undefined
    ? `${code}`
    : describePrize({ kind: "single_cards", quantity: 1, ...selector }, prizeNames(NO_NAMES));
};

const CURRENCIES = [
  { currency: "diamond", name: "diamonds" },
  { currency: "rhythm_point", name: "rhythm points" },
  { currency: "headphone", name: "headphones" },
] as const;

/** A list of cards, wallpapers and other things, each with its own fields. */
export function PrizePicker({
  prizes,
  onChange,
}: {
  prizes: ReadonlyArray<Prize>;
  onChange: (prizes: ReadonlyArray<Prize>) => void;
}) {
  const options = useSuspenseQuery(prizeOptionsQuery).data;
  const kinds = newPrizes(options);

  return (
    <>
      {prizes.map((prize, index) => (
        <FieldSet key={index} className="rounded-lg border p-3">
          <FieldLegend className="mb-0 px-1">
            {kinds.find((kind) => kind.prize.kind === prize.kind)?.label}
          </FieldLegend>
          <PrizeFields
            prize={prize}
            options={options}
            onChange={(changed) => onChange(prizes.with(index, changed))}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            onClick={() => onChange(prizes.toSpliced(index, 1))}
          >
            Remove
          </Button>
        </FieldSet>
      ))}
      {prizes.length < MOST_PRIZES && (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button type="button" variant="outline" className="self-start" />}
          >
            Add something else
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-auto">
            {kinds.map(({ label, prize }) => (
              <DropdownMenuItem key={label} onClick={() => onChange([...prizes, prize])}>
                {label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </>
  );
}

export function PrizeFields({
  prize,
  options,
  onChange,
}: {
  prize: Prize;
  options: PrizeOptions;
  onChange: (prize: Prize) => void;
}) {
  switch (prize.kind) {
    case "pack":
      return (
        <div className="grid gap-4 sm:grid-cols-2">
          <Choice
            label="Kind"
            value={prize.pack}
            choices={PACK_KINDS.map((pack) => ({
              value: pack,
              label: `${pack.slice(0, 1).toUpperCase()}${pack.slice(1)}`,
            }))}
            onChange={(pack) => onChange({ ...prize, pack })}
          />
          <Choice
            label="Cards in it"
            value={prize.size}
            choices={PACK_SIZES.map((size) => ({ value: size, label: `${size}` }))}
            onChange={(size) => onChange({ ...prize, size })}
          />
          <PoolField
            pool={prize.pool}
            options={options}
            onChange={(pool) => onChange({ ...prize, pool })}
          />
        </div>
      );
    case "single_cards":
      return (
        <div className="grid gap-4 sm:grid-cols-2">
          <Choice
            label="Grade"
            value={prize.grade}
            choices={([4, 3, 2, 1, 0] as const).map((grade) => ({
              value: grade,
              label: GRADE_LETTERS[grade],
            }))}
            onChange={(grade) => onChange({ ...prize, grade })}
          />
          <NumberField
            label="Number"
            unit="cards"
            min={1}
            max={100}
            value={prize.quantity}
            onChange={(quantity) => onChange({ ...prize, quantity })}
          />
          <PoolField
            pool={prize.pool}
            options={options}
            onChange={(pool) => onChange({ ...prize, pool })}
          />
          <SwitchField
            label="Only prism cards"
            isOn={prize.isPrism}
            onChange={(isPrism) => onChange({ ...prize, isPrism })}
          />
        </div>
      );
    case "power_ups":
      return (
        <div className="grid gap-4 sm:grid-cols-2">
          <Choice
            label="Chance to work"
            value={prize.percent}
            choices={POWER_UPS.map((percent) => ({ value: percent, label: `${percent}%` }))}
            onChange={(percent) => onChange({ ...prize, percent })}
          />
          <NumberField
            label="Number"
            unit="cards"
            min={1}
            max={100}
            value={prize.quantity}
            onChange={(quantity) => onChange({ ...prize, quantity })}
          />
        </div>
      );
    case "background":
      return (
        <Choice
          label="Which one"
          value={prize.code}
          choices={options.backgrounds.map(({ code, name }) => ({ value: code, label: name }))}
          onChange={(code) => onChange({ ...prize, code })}
        >
          Players who have it already get 400 diamonds instead.
        </Choice>
      );
    case "profile_set":
      return (
        <Choice
          label="Which one"
          value={prize.code}
          choices={options.profileSets.map(({ code, name }) => ({ value: code, label: name }))}
          onChange={(code) => onChange({ ...prize, code })}
        >
          Players get 30 diamonds for each picture they have already.
        </Choice>
      );
    case "card_choice":
      return (
        <Choice
          label="Card"
          value={prize.selector}
          choices={GIFT_SELECTORS.map((selector) => ({
            value: selector,
            label: describeSelector(selector),
          }))}
          onChange={(selector) => onChange({ ...prize, selector })}
        >
          The message stays in the mailbox until the player has picked one, or until it expires.
        </Choice>
      );
    case "currency":
      return (
        <div className="grid gap-4 sm:grid-cols-2">
          <Choice
            label="Currency"
            value={prize.currency}
            choices={CURRENCIES.map(({ currency, name }) => ({
              value: currency,
              label: `${name.slice(0, 1).toUpperCase()}${name.slice(1)}`,
            }))}
            onChange={(currency) => onChange({ ...prize, currency })}
          />
          <NumberField
            label="Amount"
            unit={CURRENCIES.find(({ currency }) => currency === prize.currency)?.name ?? ""}
            min={1}
            max={10_000_000}
            value={prize.quantity}
            onChange={(quantity) => onChange({ ...prize, quantity })}
          />
        </div>
      );
    case "theme_changer":
      return (
        <NumberField
          label="Number"
          unit="exchangers"
          min={1}
          max={100}
          value={prize.quantity}
          onChange={(quantity) => onChange({ ...prize, quantity })}
        />
      );
    case "box":
      return null;
  }
}

/** Text for a pool that a select can have as its value. */
const keyOf = (pool: CardPool): string => {
  switch (pool.kind) {
    case "regular":
    case "limited":
      return pool.kind;
    case "theme":
      return `theme ${pool.theme}`;
    case "group":
      return `group ${pool.group}`;
    case "artist":
      return `artist ${pool.artist}`;
  }
};

function PoolField({
  pool,
  options: { themes, groups, artists },
  onChange,
}: {
  pool: CardPool;
  options: PrizeOptions;
  onChange: (pool: CardPool) => void;
}) {
  const pools: ReadonlyArray<CardPool> = [
    REGULAR,
    { kind: "limited" },
    ...themes.map(({ code }): CardPool => ({ kind: "theme", theme: code, artist: null })),
    ...groups.map(({ code }): CardPool => ({ kind: "group", group: code })),
    ...artists.map(({ code }): CardPool => ({ kind: "artist", artist: code })),
  ];
  const choicesOf = (kind: "theme" | "group" | "artist", all: PrizeOptions["themes"]) =>
    all.map(({ code, name }) => ({ value: `${kind} ${code}`, label: name }));

  return (
    <Choice
      label="Cards from"
      value={keyOf(pool)}
      choices={[
        { value: "regular", label: "All regular themes" },
        { value: "limited", label: "All limited themes" },
      ]}
      sections={[
        { label: "Themes", choices: choicesOf("theme", themes) },
        { label: "Albums", choices: choicesOf("group", groups) },
        { label: "Artists", choices: choicesOf("artist", artists) },
      ]}
      onChange={(key) => {
        const chosen = pools.find((option) => keyOf(option) === key);
        if (chosen !== undefined) onChange(chosen);
      }}
    >
      Albums and artists only have their regular cards.
    </Choice>
  );
}

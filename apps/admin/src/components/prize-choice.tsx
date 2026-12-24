import { Choice } from "@/components/choice";
import { PrizeFields } from "@/components/prize-picker";
import type { PrizeOptions } from "@/lib/describe";
import { rewardKinds } from "@/lib/missions";
import type { Prize } from "@sslo/content/prizes";

/** One reward of any kind, with its details. */
export function PrizeChoice({
  prize,
  options,
  kinds = rewardKinds(options),
  onChange,
}: {
  prize: Prize;
  options: PrizeOptions;
  /** What can be chosen. */
  kinds?: ReturnType<typeof rewardKinds>;
  onChange: (prize: Prize) => void;
}) {
  return (
    <>
      <Choice
        label="What players get"
        value={prize.kind}
        choices={[
          ...kinds.map((kind) => ({ value: kind.prize.kind, label: kind.label })),
          ...(prize.kind === "box"
            ? [{ value: prize.kind, label: "A random box of the original event" }]
            : []),
        ]}
        onChange={(chosen) => {
          const kind = kinds.find((candidate) => candidate.prize.kind === chosen);
          if (kind !== undefined) onChange(kind.prize);
        }}
      />
      <PrizeFields prize={prize} options={options} onChange={onChange} />
    </>
  );
}

import { describeChange } from "@/lib/describe";
import { gameQuery } from "@/lib/queries/content";
import type { ContentChange } from "@sslo/content/changes";
import { useSuspenseQuery } from "@tanstack/react-query";

/** What changed, with the old and the new value. */
export function ChangeList({ changes }: { changes: ReadonlyArray<ContentChange> }) {
  const game = useSuspenseQuery(gameQuery).data;
  return (
    <ul className="flex flex-col gap-2">
      {changes.map((change) => {
        const { title, from, to } = describeChange(game, change);
        return (
          <li key={`${title}:${from}:${to}`}>
            <span className="font-medium">{title}</span>
            <span className="block text-muted-foreground">
              {from !== undefined && to !== undefined ? `${from} → ${to}` : (to ?? from)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

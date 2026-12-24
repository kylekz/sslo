import { describeChange } from "@/lib/describe";
import { eventsQuery, gameQuery, themesQuery } from "@/lib/queries/content";
import type { ContentChange } from "@sslo/content/changes";
import { useSuspenseQuery } from "@tanstack/react-query";

/** What changed, with the old and the new value. */
export function ChangeList({ changes }: { changes: ReadonlyArray<ContentChange> }) {
  const { products } = useSuspenseQuery(gameQuery).data;
  const releases = useSuspenseQuery(themesQuery).data;
  const events = useSuspenseQuery(eventsQuery).data;
  const game = { products, releases, events };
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

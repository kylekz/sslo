import { Page } from "@/components/page";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatNumber, formatTime } from "@/lib/format";
import { playersQuery } from "@/lib/queries/players";
import { cn } from "@/lib/utils";
import { Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Schema } from "effect";

const Search = Schema.Struct({ q: Schema.optional(Schema.String) });

export const Route = createFileRoute("/_admin/players/")({
  validateSearch: Schema.toStandardSchemaV1(Search),
  loaderDeps: ({ search }) => ({ text: search.q ?? "" }),
  loader: ({ context, deps }) => context.queryClient.query(playersQuery(deps.text)),
  component: Players,
});

function Players() {
  const { q = "" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data } = useQuery(playersQuery(q));

  return (
    <Page title="Players">
      <InputGroup className="max-w-sm">
        <InputGroupAddon>
          <HugeiconsIcon icon={Search01Icon} strokeWidth={2} />
        </InputGroupAddon>
        <InputGroupInput
          type="search"
          aria-label="Search players"
          placeholder="Nickname, member ID or player number"
          maxLength={64}
          defaultValue={q}
          onChange={(event) =>
            navigate({ search: { q: event.target.value || undefined }, replace: true })
          }
        />
      </InputGroup>
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nickname</TableHead>
              <TableHead className="max-sm:hidden">Number</TableHead>
              <TableHead className="max-sm:hidden">Member ID</TableHead>
              <TableHead className="text-right">Diamonds</TableHead>
              <TableHead className="text-right max-sm:hidden">Rhythm points</TableHead>
              <TableHead className="text-right">Last login</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data?.players.map((player) => (
              <TableRow key={player.id}>
                <TableCell>
                  <Link
                    to="/players/$playerId"
                    params={{ playerId: player.id }}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {player.nickname}
                  </Link>
                </TableCell>
                <TableCell className="max-sm:hidden">{player.id}</TableCell>
                <TableCell
                  className={cn("max-sm:hidden", !player.username && "text-muted-foreground")}
                >
                  {player.username ?? "Guest"}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatNumber(player.diamonds)}
                </TableCell>
                <TableCell className="text-right tabular-nums max-sm:hidden">
                  {formatNumber(player.rhythmPoints)}
                </TableCell>
                <TableCell className="text-right max-sm:whitespace-normal">
                  {player.lastLoginAt === null ? "Not lately" : formatTime(player.lastLoginAt)}
                </TableCell>
              </TableRow>
            ))}
            {data?.players.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                  No player matches that.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {data?.hasMore && (
        <p className="text-muted-foreground">
          These are the 25 who logged in last. Search to find others.
        </p>
      )}
    </Page>
  );
}

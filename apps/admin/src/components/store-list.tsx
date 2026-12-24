import { EmptyRow } from "@/components/empty-row";
import { Page } from "@/components/page";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Status } from "@/lib/server/themeLibrary.server";
import { PlusSignIcon, Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { type ReactNode, useState } from "react";

type Column<Item> = { readonly title: string; readonly cell: (item: Item) => ReactNode };

/** A page with everything of one kind that the shop has. Opening something shows it in a window. */
export function StoreList<Item extends { readonly code: number; readonly status: Status }>({
  title,
  description,
  newLabel,
  items,
  nameOf,
  detailOf,
  columns,
  onNew,
  onOpen,
  children,
}: {
  title: string;
  description: string;
  newLabel: string;
  items: ReadonlyArray<Item>;
  nameOf: (item: Item) => string;
  /** Below the name. The search finds it as well. */
  detailOf: (item: Item) => string;
  columns: ReadonlyArray<Column<Item>>;
  onNew: () => void;
  onOpen: (item: Item) => void;
  /** The window that is open. */
  children: ReactNode;
}) {
  const [text, setText] = useState("");
  const shown = items.filter((item) =>
    `${nameOf(item)} ${detailOf(item)}`.toLowerCase().includes(text.trim().toLowerCase()),
  );
  return (
    <Page
      title={title}
      description={description}
      actions={
        <Button onClick={onNew}>
          <HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} data-icon="inline-start" />
          {newLabel}
        </Button>
      }
    >
      <InputGroup className="max-w-sm">
        <InputGroupAddon>
          <HugeiconsIcon icon={Search01Icon} strokeWidth={2} />
        </InputGroupAddon>
        <InputGroupInput
          type="search"
          aria-label={`Search ${title.toLowerCase()}`}
          placeholder="Search"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </InputGroup>
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              {columns.map((column, index) => (
                <TableHead key={column.title} className={index > 0 ? "max-sm:hidden" : undefined}>
                  {column.title}
                </TableHead>
              ))}
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((item) => (
              <TableRow key={item.code}>
                {columns.map((column, index) => (
                  <TableCell
                    key={column.title}
                    className={index > 0 ? "max-sm:hidden" : "max-sm:whitespace-normal"}
                  >
                    {index > 0 ? (
                      column.cell(item)
                    ) : (
                      <div className="flex items-center gap-2">
                        {column.cell(item)}
                        <div>
                          <button
                            type="button"
                            className="block text-left font-medium underline-offset-4 hover:underline"
                            onClick={() => onOpen(item)}
                          >
                            {nameOf(item)}
                          </button>
                          <span className="text-muted-foreground">{detailOf(item)}</span>
                        </div>
                      </div>
                    )}
                  </TableCell>
                ))}
                <TableCell>
                  <StatusBadge status={item.status} />
                </TableCell>
              </TableRow>
            ))}
            {shown.length === 0 && (
              <EmptyRow columns={columns.length + 1}>
                {items.length === 0 ? "There is nothing yet." : "Nothing matches that."}
              </EmptyRow>
            )}
          </TableBody>
        </Table>
      </div>
      {children}
    </Page>
  );
}

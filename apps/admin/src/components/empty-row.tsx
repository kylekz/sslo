import { TableCell, TableRow } from "@/components/ui/table";
import type { ReactNode } from "react";

/** Stands in a table that has nothing to show. */
export function EmptyRow({ columns, children }: { columns: number; children: ReactNode }) {
  return (
    <TableRow>
      <TableCell colSpan={columns} className="h-24 text-center text-muted-foreground">
        {children}
      </TableCell>
    </TableRow>
  );
}

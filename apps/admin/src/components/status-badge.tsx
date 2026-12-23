import { Badge, type badgeVariants } from "@/components/ui/badge";
import type { Status } from "@/lib/server/themeLibrary.server";
import type { VariantProps } from "class-variance-authority";

const STATUS = {
  live: { label: "In the game", variant: "secondary" },
  released: { label: "Next publication", variant: "default" },
  draft: { label: "Draft", variant: "outline" },
} as const satisfies Record<
  Status,
  { readonly label: string; readonly variant: VariantProps<typeof badgeVariants>["variant"] }
>;

export function StatusBadge({ status }: { status: Status }) {
  return <Badge variant={STATUS[status].variant}>{STATUS[status].label}</Badge>;
}

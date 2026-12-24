import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldError, FieldGroup } from "@/components/ui/field";
import { useChange } from "@/hooks/use-change";
import type { Finished } from "@/lib/finished";
import { $deleteNews } from "@/lib/functions/news";
import { $deleteStoreItem } from "@/lib/functions/store";
import { report } from "@/lib/refusals";
import type { ChangeResult } from "@/lib/server/forms.server";
import type { Status } from "@/lib/server/themeLibrary.server";
import type { Item } from "@sslo/content/catalogChanges";
import type { ReactNode } from "react";

/** The window that changes something in the shop or a banner in the lobby, or adds it. */
export function StoreDialog<Design>({
  item,
  saved,
  title,
  description,
  finished,
  save,
  onClose,
  children,
}: {
  item: Item;
  /** Undefined for something new. */
  saved: { readonly code: number; readonly status: Status } | undefined;
  title: string;
  description: string;
  finished: Finished<Design>;
  save: (design: Design) => Promise<ChangeResult>;
  onClose: () => void;
  children: ReactNode;
}) {
  const closeAfter = (success: string) => (result: ChangeResult) => {
    if (report(result, success)) onClose();
  };
  const change = useChange({ change: save, onSuccess: closeAfter("Saved to the draft.") });
  const remove = useChange({
    change: (code: number) =>
      item === "news"
        ? $deleteNews({ data: { code } })
        : $deleteStoreItem({ data: { item, code } }),
    onSuccess: closeAfter("Deleted."),
  });
  const isPending = change.isPending || remove.isPending;
  // Players own things from the shop, but no banners
  const canDelete = item === "news" || saved?.status !== "live";
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          className="contents"
          onSubmit={(submitted) => {
            submitted.preventDefault();
            if (finished.kind === "ready") change.mutate(finished.design);
          }}
        >
          <FieldGroup>
            {children}
            {finished.kind === "missing" && <FieldError>{finished.what}</FieldError>}
          </FieldGroup>
          <DialogFooter>
            {saved !== undefined && canDelete && (
              <Button
                type="button"
                variant="destructive"
                className="sm:mr-auto"
                disabled={isPending}
                onClick={() => remove.mutate(saved.code)}
              >
                Delete
              </Button>
            )}
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending || finished.kind === "missing"}>
              Save to draft
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

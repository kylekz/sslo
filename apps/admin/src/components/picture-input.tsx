import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { useId } from "react";

/** A picture that can be replaced by clicking on it. Without `onPick` it only shows the picture. */
export function PictureInput({
  label,
  picture,
  emptyLabel = "Add",
  isPending = false,
  className,
  onPick,
}: {
  /** Says what the picture is, for people who cannot see it. */
  label: string;
  picture: string | null;
  emptyLabel?: string;
  isPending?: boolean;
  /** Sets the shape, such as aspect-square. */
  className: string;
  onPick?: (file: File) => void;
}) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      data-editable={onPick !== undefined || undefined}
      className={cn(
        "relative grid place-items-center overflow-hidden rounded-md border bg-muted text-muted-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring data-editable:cursor-pointer data-editable:hover:border-ring data-editable:hover:opacity-90",
        className,
      )}
    >
      {picture !== null && (
        <img
          src={picture}
          alt={label}
          loading="lazy"
          className="absolute inset-0 size-full object-cover"
        />
      )}
      {isPending ? (
        <Spinner className="relative" />
      ) : (
        picture === null && <span className="p-1 text-center">{emptyLabel}</span>
      )}
      {onPick !== undefined && (
        <input
          id={id}
          type="file"
          accept="image/*"
          aria-label={label}
          className="sr-only"
          disabled={isPending}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file !== undefined) onPick(file);
            // Picking the same file again counts as a new choice
            event.target.value = "";
          }}
        />
      )}
    </label>
  );
}

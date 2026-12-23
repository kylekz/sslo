import { cn } from "@/lib/utils";

/** A few cards of a theme. Its name is always next to them, so they need no description. */
export function ReleasePictures({
  pictures,
  size,
}: {
  pictures: ReadonlyArray<string>;
  size: "small" | "large";
}) {
  return (
    <div className="flex gap-1">
      {(size === "small" ? pictures.slice(0, 2) : pictures).map((picture) => (
        <img
          key={picture}
          src={picture}
          alt=""
          loading="lazy"
          className={cn(
            "bg-muted",
            size === "small"
              ? "h-9 w-auto max-w-none rounded-sm max-sm:last:not-first:hidden"
              : "min-w-0 flex-1 rounded-md",
          )}
        />
      ))}
    </div>
  );
}

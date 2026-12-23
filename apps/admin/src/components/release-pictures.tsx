import type { ReleaseInfo } from "@/lib/server/gameTables.server";

/** A few cards of a release. The name is always next to them, so they need no description. */
export function ReleasePictures({
  release,
  size,
}: {
  release: ReleaseInfo;
  size: "small" | "large";
}) {
  const samples = size === "small" ? release.samples.slice(0, 2) : release.samples;
  return (
    <div className="flex gap-1">
      {samples.map((card) => (
        <img
          key={card}
          src={`/pictures/${card}`}
          alt=""
          loading="lazy"
          className={
            size === "small"
              ? "h-9 w-auto max-w-none rounded-sm bg-muted max-sm:last:hidden"
              : "min-w-0 flex-1 rounded-md bg-muted"
          }
        />
      ))}
    </div>
  );
}

import { Eye } from "lucide-react";
import type { Show } from "@/core/types";
import { cn } from "@/lib/utils";

const initials = (s: string) =>
  s
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

/** Simulated stage used until LiveKit Cloud is connected (the VideoAdapter's demo mode). */
export function Stage({
  show,
  compact = false,
  demo = true,
}: {
  show: Show;
  compact?: boolean;
  demo?: boolean;
}) {
  const live = show.status === "live";
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-xl bg-stage text-stage-foreground",
        compact ? "aspect-[16/10]" : "aspect-video",
      )}
    >
      <div
        aria-hidden
        className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,#1d3a93_0%,transparent_65%)]"
      />
      <div aria-hidden className="absolute inset-0 grid place-items-center">
        <div
          className={cn(
            "grid place-items-center rounded-full border-4 border-gold font-display font-extrabold",
            compact ? "size-16 text-xl" : "size-28 text-4xl",
          )}
        >
          {initials(show.host)}
        </div>
      </div>
      <div className="absolute left-3 top-3 flex items-center gap-2">
        {live ? (
          <span className="rounded-md bg-live px-2 py-0.5 text-xs font-bold text-live-foreground">
            LIVE
          </span>
        ) : (
          <span className="rounded-md bg-card px-2 py-0.5 text-xs font-bold text-card-foreground">
            UPCOMING
          </span>
        )}
        {live ? (
          <span className="flex items-center gap-1 rounded-md bg-overlay px-2 py-0.5 text-xs font-semibold">
            <Eye className="size-3.5" aria-hidden />
            {show.viewers.toLocaleString("en-US")}
          </span>
        ) : null}
      </div>
      {!compact && demo ? (
        <p className="absolute bottom-2 right-3 rounded bg-overlay px-2 py-0.5 text-[11px]">
          Simulated stage: video starts when LiveKit is connected
        </p>
      ) : null}
      {compact ? (
        <p className="absolute bottom-2 left-3 right-3 truncate text-sm font-semibold">
          {show.host}
        </p>
      ) : null}
    </div>
  );
}

import { Link } from "@tanstack/react-router";
import { CalendarClock, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useApp } from "@/store/context";
import { money } from "@/core/pricing";
import { totalOf } from "@/core/pricing";
import { Stage } from "@/components/app/Stage";
import { Empty, PageHeader, Pill, SampleNote, Stat, whenLabel } from "@/components/app/kit";

export default function Floor() {
  const { data, pending, profile } = useApp();
  const live = data.shows.filter((s) => s.status === "live");
  const mine = new Set(profile.categories);
  const upcoming = data.shows
    .filter((s) => s.status === "scheduled")
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const openValue = data.quotes
    .filter((q) => q.status === "sent" || q.status === "awaiting_approval")
    .reduce((t, q) => t + totalOf(q), 0);
  const lotOf = (id?: string) => data.lots.find((l) => l.id === id);
  const seller = profile.role === "wholesaler" || profile.role === "creator_wholesaler";

  return (
    <div>
      <PageHeader
        title={profile.name ? `Welcome back, ${profile.name.split(" ")[0]}` : "The floor"}
        sub="Live wholesale shows with an AI sourcing agent in every room."
        action={
          seller ? (
            <Button asChild className="h-11">
              <Link to="/studio">
                <Plus className="size-4" />
                Schedule a show
              </Link>
            </Button>
          ) : undefined
        }
      />

      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Live now"
          value={live.length}
          sub={`${live.reduce((t, s) => t + s.viewers, 0).toLocaleString("en-US")} buyers watching`}
        />
        <Stat
          label="Waiting for you"
          value={pending.length}
          sub={
            <Link to="/approvals" data-allow-small className="underline underline-offset-2">
              Open approvals
            </Link>
          }
        />
        <Stat label="Open quote value" value={money(openValue)} sub="Sent or awaiting approval" />
        <Stat label="Agent finds" value={data.cards.length} sub="Supplier searches this session" />
      </div>

      <h2 className="mb-3 font-display text-2xl font-extrabold">Live now</h2>
      {live.length ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {live.map((s) => {
            const lot = lotOf(s.currentLotId);
            return (
              <Link
                key={s.id}
                to="/live/$showId"
                params={{ showId: s.id }}
                className="group rounded-2xl border bg-card p-3 transition-shadow hover:shadow-md"
              >
                <Stage show={s} compact />
                <div className="mt-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold leading-snug group-hover:underline">{s.title}</p>
                    <p className="mt-0.5 truncate text-sm text-muted-foreground">
                      {lot ? `Now selling: ${lot.title}` : s.category}
                    </p>
                  </div>
                  {mine.has(s.category) ? <Pill t="gold">For you</Pill> : null}
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <Empty title="No shows are live right now">Upcoming shows are listed below.</Empty>
      )}

      <h2 className="mb-3 mt-10 font-display text-2xl font-extrabold">Coming up</h2>
      {upcoming.length ? (
        <ul className="divide-y rounded-2xl border bg-card">
          {upcoming.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-3 p-4">
              <CalendarClock className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{s.title}</p>
                <p className="text-sm text-muted-foreground">
                  {s.host} · {s.category}
                </p>
              </div>
              <span className="whitespace-nowrap text-sm font-semibold">
                {whenLabel(s.startsAt)}
              </span>
              <Button asChild variant="outline" className="h-11">
                <Link to="/live/$showId" params={{ showId: s.id }}>
                  Preview
                </Link>
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <Empty title="Nothing scheduled" />
      )}
      <div className="mt-6">
        <SampleNote />
      </div>
    </div>
  );
}

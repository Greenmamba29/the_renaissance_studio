import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useApp } from "@/store/context";
import { count, money, totalOf, unitPriceOf } from "@/core/pricing";
import type { QuoteStatus } from "@/core/types";
import {
  Empty,
  PageHeader,
  QuotePill,
  SampleNote,
  sampleLabel,
  timeAgo,
} from "@/components/app/kit";
import { cn } from "@/lib/utils";

const FILTERS: { id: "all" | QuoteStatus; label: string }[] = [
  { id: "all", label: "All" },
  { id: "awaiting_approval", label: "Awaiting approval" },
  { id: "sent", label: "Sent" },
  { id: "accepted", label: "Accepted" },
];

export default function Quotes() {
  const { data } = useApp();
  const [f, setF] = useState<(typeof FILTERS)[number]["id"]>("all");
  const list = data.quotes
    .filter((q) => f === "all" || q.status === f)
    .slice()
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return (
    <div>
      <PageHeader
        title="Quotes"
        sub="Tiered prices, MOQ, samples and terms for every supply deal. Big orders close after the sample lands."
      />
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter quotes">
        {FILTERS.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-pressed={f === x.id}
            onClick={() => setF(x.id)}
            className={cn(
              "min-h-11 rounded-full border px-4 text-sm font-semibold",
              f === x.id ? "border-primary bg-primary text-primary-foreground" : "bg-card",
            )}
          >
            {x.label}
          </button>
        ))}
      </div>
      {list.length ? (
        <ul className="grid gap-3">
          {list.map((q) => (
            <li key={q.id}>
              <Link
                to="/quotes/$quoteId"
                params={{ quoteId: q.id }}
                className="grid gap-2 rounded-xl border bg-card p-4 transition-shadow hover:shadow-md sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{q.number}</span>
                    <QuotePill status={q.status} />
                    <span className="text-xs text-muted-foreground">
                      {sampleLabel(q.sample)} · {timeAgo(q.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 truncate">
                    {count(q.qty)} × {q.item}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {q.seller} → {q.buyer}
                  </p>
                </div>
                <div className="sm:text-right">
                  <p className="font-display text-xl font-extrabold tabular-nums">
                    {money(totalOf(q))}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {money(unitPriceOf(q), true)} per unit · {q.terms}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty title="No quotes here">Quotes appear when the agent drafts one in a show.</Empty>
      )}
      <div className="mt-6">
        <SampleNote />
      </div>
    </div>
  );
}

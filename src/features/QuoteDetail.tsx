import { Link } from "@tanstack/react-router";
import { ArrowLeft, PackageCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useApp } from "@/store/context";
import { count, money, tierFor, totalOf, unitPriceOf } from "@/core/pricing";
import { Empty, QuotePill, SampleNote, sampleLabel } from "@/components/app/kit";

export default function QuoteDetail({ quoteId }: { quoteId: string }) {
  const { data, dispatch, requests } = useApp();
  const q = data.quotes.find((x) => x.id === quoteId);
  if (!q)
    return (
      <Empty title="Quote not found">
        <Link to="/quotes" data-allow-small className="underline">
          All quotes
        </Link>
      </Empty>
    );
  const active = tierFor(q.tiers, q.qty);
  const waiting = requests.some(
    (r) => r.status === "pending" && r.payload.kind === "quote.send" && r.payload.quoteId === q.id,
  );
  const show = q.showId ? data.shows.find((s) => s.id === q.showId) : undefined;
  return (
    <div className="max-w-3xl">
      <Button asChild variant="ghost" className="mb-3 h-11 px-2">
        <Link to="/quotes">
          <ArrowLeft className="size-4" />
          Quotes
        </Link>
      </Button>
      <div className="rounded-2xl border bg-card p-5 md:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-muted-foreground">Quote {q.number}</p>
            <h1 className="font-display text-3xl font-extrabold leading-tight">
              {count(q.qty)} × {q.item}
            </h1>
            <p className="mt-1 text-muted-foreground">
              {q.seller} → {q.buyer}
              {show ? ` · from "${show.title}"` : ""}
            </p>
          </div>
          <QuotePill status={q.status} />
        </div>
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-muted p-3">
            <p className="text-sm text-muted-foreground">Order value</p>
            <p className="font-display text-2xl font-extrabold tabular-nums">{money(totalOf(q))}</p>
          </div>
          <div className="rounded-xl bg-muted p-3">
            <p className="text-sm text-muted-foreground">Unit price</p>
            <p className="font-display text-2xl font-extrabold tabular-nums">
              {money(unitPriceOf(q), true)}
            </p>
          </div>
          <div className="rounded-xl bg-muted p-3">
            <p className="text-sm text-muted-foreground">Minimum order</p>
            <p className="font-display text-2xl font-extrabold tabular-nums">{count(q.moq)}</p>
          </div>
        </div>
        <h2 className="mt-7 font-semibold">Price tiers</h2>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="py-2 font-semibold">Quantity</th>
                <th className="py-2 text-right font-semibold">Per unit</th>
                <th className="py-2 text-right font-semibold">At that quantity</th>
              </tr>
            </thead>
            <tbody>
              {q.tiers.map((t) => (
                <tr
                  key={t.minQty}
                  className={
                    t === active ? "bg-accent font-semibold text-accent-foreground" : "border-b"
                  }
                >
                  <td className="py-2 pl-1">{count(t.minQty)}+</td>
                  <td className="py-2 text-right tabular-nums">{money(t.unitPrice, true)}</td>
                  <td className="py-2 pr-1 text-right tabular-nums">
                    {money(t.unitPrice * t.minQty)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <dl className="mt-6 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Payment terms</dt>
            <dd className="font-semibold">{q.terms}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Valid for</dt>
            <dd className="font-semibold">{q.validDays} days</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Sample</dt>
            <dd className="font-semibold">{sampleLabel(q.sample)}</dd>
          </div>
          {q.sourcedFrom ? (
            <div>
              <dt className="text-muted-foreground">Sourced from</dt>
              <dd className="font-semibold">{q.sourcedFrom}</dd>
            </div>
          ) : null}
        </dl>
        <div className="mt-7 flex flex-wrap gap-3">
          {q.status === "awaiting_approval" ? (
            <Button asChild className="h-12">
              <Link to="/approvals">{waiting ? "Review before sending" : "Open approvals"}</Link>
            </Button>
          ) : null}
          {q.status === "sent" ? (
            <>
              <Button
                className="h-12 bg-success text-success-foreground hover:bg-success/90"
                onClick={() =>
                  dispatch({ type: "buyerQuote", quoteId: q.id, decision: "accepted" })
                }
              >
                Accept as buyer
              </Button>
              <Button
                variant="outline"
                className="h-12"
                onClick={() =>
                  dispatch({ type: "buyerQuote", quoteId: q.id, decision: "declined" })
                }
              >
                Decline
              </Button>
            </>
          ) : null}
          {q.sample === "none" && q.status !== "declined" ? (
            <Button
              variant="outline"
              className="h-12"
              onClick={() => dispatch({ type: "requestSample", quoteId: q.id })}
            >
              <PackageCheck className="size-4" />
              Request a sample
            </Button>
          ) : null}
        </div>
        <p className="mt-4 text-xs text-muted-foreground">
          Large supply orders usually close after the sample arrives. Accepting here records the
          buyer's commitment; checkout runs through Mercur once Medusa Cloud is connected.
        </p>
      </div>
      <div className="mt-4">
        <SampleNote />
      </div>
    </div>
  );
}

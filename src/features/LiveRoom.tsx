import { useMemo, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Bot, Factory, Megaphone, Radio, Send, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useApp } from "@/store/context";
import { count, money } from "@/core/pricing";
import type { SourcingCard } from "@/core/types";
import { cn } from "@/lib/utils";
import { Stage } from "@/components/app/Stage";
import { Empty, Pill, SampleNote, timeAgo, whenLabel } from "@/components/app/kit";

const EXAMPLES = [
  "Need 2,000 stainless bottles under $3.20",
  "10k compostable cups",
  "500 heavyweight hoodies around $8",
  "1,000 nitrile gloves",
];

function AgentCard({ card, quoteWaiting }: { card: SourcingCard; quoteWaiting: boolean }) {
  return (
    <article
      className="overflow-hidden rounded-xl border bg-card"
      aria-label={`Sourcing results for ${card.ask.item}`}
    >
      <header className="flex items-center justify-between gap-2 bg-gold px-4 py-2 text-gold-foreground">
        <span className="flex items-center gap-2 text-sm font-bold">
          <Bot className="size-4" aria-hidden />
          Sourcing agent
        </span>
        <span className="text-xs font-semibold">
          {card.posted ? "Shown to the room" : "Not posted yet"}
        </span>
      </header>
      <div className="p-4">
        <p className="text-sm text-muted-foreground">
          {count(card.ask.qty)} × {card.ask.item}
          {card.ask.targetPrice ? `, target ${money(card.ask.targetPrice, true)}` : ""}
        </p>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="text-sm text-muted-foreground">Price to beat</span>
          <span className="font-display text-3xl font-extrabold tabular-nums">
            {money(card.priceToBeat, true)}
          </span>
          <span className="text-sm text-muted-foreground">per unit</span>
        </div>
        <ul className="mt-3 divide-y text-sm">
          {card.options.map((o) => (
            <li key={o.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3 py-2.5">
              <Factory className="mt-0.5 size-4 text-muted-foreground" aria-hidden />
              <span className="min-w-0">
                <span className="block font-semibold">{o.supplier}</span>
                <span className="block text-xs text-muted-foreground">
                  {o.location} · rated {o.rating} · MOQ {count(o.moq)} · {o.leadDays}-day lead ·
                  sample in {o.sampleDays} days
                </span>
              </span>
              <span className="whitespace-nowrap font-semibold tabular-nums">
                {money(o.unitPrice, true)}
              </span>
            </li>
          ))}
        </ul>
        {quoteWaiting ? (
          <p className="mt-3 rounded-lg bg-accent p-2.5 text-sm text-accent-foreground">
            A resale quote is drafted on this price.{" "}
            <Link
              to="/approvals"
              data-allow-small
              className="font-semibold underline underline-offset-2"
            >
              Review it before it goes out
            </Link>
            .
          </p>
        ) : null}
      </div>
    </article>
  );
}

export default function LiveRoom({ showId }: { showId: string }) {
  const { data, dispatch, state, requests, profile } = useApp();
  const show = data.shows.find((s) => s.id === showId);
  const [chat, setChat] = useState("");
  const [heard, setHeard] = useState("");
  const [offer, setOffer] = useState<{ qty: string; price: string } | null>(null);
  const chatFeed = useMemo(() => data.chat.filter((m) => m.showId === showId), [data.chat, showId]);
  const cards = data.cards
    .filter((c) => c.showId === showId)
    .slice()
    .reverse();
  const offers = data.offers
    .filter((o) => o.showId === showId)
    .slice()
    .reverse();

  if (!show)
    return (
      <Empty title="This show doesn't exist">
        <Link to="/floor" data-allow-small className="underline">
          Back to the floor
        </Link>
      </Empty>
    );
  const lot =
    data.lots.find((l) => l.id === show.currentLotId) ??
    data.lots.find((l) => l.id === show.lotIds[0]);
  const live = show.status === "live";
  const isHost = show.host === (profile.company || "") || state.orgId === "org_harbor";
  const pendingFor = (kind: string, id: string) =>
    requests.some(
      (r) =>
        r.status === "pending" &&
        r.payload.kind === kind &&
        ("quoteId" in r.payload
          ? r.payload.quoteId === id
          : "offerId" in r.payload
            ? r.payload.offerId === id
            : false),
    );
  const quoteWaitingFor = (c: SourcingCard) =>
    data.quotes.some(
      (q) =>
        q.showId === c.showId &&
        q.item === c.ask.item &&
        q.status === "awaiting_approval" &&
        pendingFor("quote.send", q.id),
    );
  const lastHeard = state.lastHeard?.showId === showId ? state.lastHeard : undefined;

  const sendChat = (e: FormEvent) => {
    e.preventDefault();
    dispatch({ type: "chat", showId, text: chat });
    setChat("");
  };
  const sendHeard = (text: string) => {
    if (!text.trim()) return;
    dispatch({ type: "listen", showId, text });
    setHeard("");
  };
  const submitOffer = (e: FormEvent) => {
    e.preventDefault();
    if (!offer || !lot) return;
    const qty = Number(offer.qty.replace(/,/g, ""));
    const price = Number(offer.price);
    if (!(qty > 0) || !(price > 0)) return;
    dispatch({ type: "offer", showId, lotId: lot.id, qty, unitPrice: price });
    setOffer(null);
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Button asChild variant="ghost" className="h-11 px-2">
          <Link to="/floor">
            <ArrowLeft className="size-4" />
            Floor
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-2xl font-extrabold leading-tight md:text-3xl">
            {show.title}
          </h1>
          <p className="text-sm text-muted-foreground">
            {show.host} ·{" "}
            {live
              ? `live for ${timeAgo(show.startsAt).replace(" ago", "")}`
              : whenLabel(show.startsAt)}
          </p>
        </div>
        {!live && isHost && show.status === "scheduled" ? (
          <Button className="h-11" onClick={() => dispatch({ type: "goLive", showId })}>
            Go live now
          </Button>
        ) : null}
        {show.broadcast?.restreamIds.length ? (
          <Pill t="good">
            Also on {show.broadcast.restreamIds.length} platform
            {show.broadcast.restreamIds.length === 1 ? "" : "s"}
          </Pill>
        ) : null}
        {isHost ? (
          <Button asChild variant="outline" className="h-11">
            <Link to="/go-live/$showId" params={{ showId }}>
              <Radio className="size-4" aria-hidden />
              Broadcast
            </Link>
          </Button>
        ) : null}
      </div>

      {!show.aiDisclosed && live ? (
        <div
          className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border-2 border-warning bg-card p-3 text-sm"
          role="alert"
        >
          <Megaphone className="size-5 text-warning" aria-hidden />
          <p className="min-w-0 flex-1">
            The room hasn't been told an AI assistant is listening. Guardian blocks agent posts and
            quotes until you tell them.
          </p>
          <Button className="h-11" onClick={() => dispatch({ type: "disclose", showId })}>
            Tell the room
          </Button>
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <section aria-label="Stage" className="min-w-0 space-y-4">
          <Stage show={show} />
          {lot ? (
            <div className="rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Now selling
                  </p>
                  <p className="text-lg font-semibold leading-snug">{lot.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {count(lot.units)} available · MOQ {count(lot.moq)} ·{" "}
                    {money(lot.unitPrice, true)} per {lot.unitLabel}
                  </p>
                </div>
                <span className="font-display text-3xl font-extrabold tabular-nums">
                  {money(lot.unitPrice, true)}
                </span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <Button
                  variant="outline"
                  className="h-12"
                  disabled={!live}
                  onClick={() => setOffer({ qty: String(lot.moq), price: String(lot.floorPrice) })}
                >
                  Make an offer
                </Button>
                <Button
                  className="h-12 bg-gold text-gold-foreground hover:bg-gold/90"
                  disabled={!live}
                  onClick={() => sendHeard(`Need ${lot.moq * 2} ${lot.title.split(",")[0]}`)}
                >
                  <Sparkles className="size-4" />
                  Source it cheaper
                </Button>
              </div>
              {show.lotIds.length > 1 && isHost ? (
                <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Switch lot">
                  {show.lotIds.map((id) => {
                    const l = data.lots.find((x) => x.id === id);
                    return l ? (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={id === lot.id}
                        onClick={() => dispatch({ type: "setLot", showId, lotId: id })}
                        className={cn(
                          "min-h-11 rounded-full border px-3 text-sm",
                          id === lot.id
                            ? "border-primary bg-primary text-primary-foreground"
                            : "bg-background",
                        )}
                      >
                        {l.title.split(",")[0]}
                      </button>
                    ) : null;
                  })}
                </div>
              ) : null}
            </div>
          ) : null}

          {offers.length ? (
            <div className="rounded-xl border bg-card p-4">
              <h2 className="font-semibold">Offers in this show</h2>
              <ul className="mt-2 divide-y text-sm">
                {offers.map((o) => (
                  <li key={o.id} className="flex flex-wrap items-center gap-2 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold">{o.buyer}</span> · {count(o.qty)} at{" "}
                      {money(o.unitPrice, true)}
                      {o.counterPrice ? ` · countered ${money(o.counterPrice, true)}` : ""}
                    </span>
                    {pendingFor("offer.accept", o.id) || pendingFor("offer.counter", o.id) ? (
                      <Link
                        to="/approvals"
                        data-allow-small
                        className="text-sm font-semibold text-primary underline underline-offset-2"
                      >
                        Deal desk proposal waiting
                      </Link>
                    ) : (
                      <Pill
                        t={
                          o.status === "accepted"
                            ? "good"
                            : o.status === "declined"
                              ? "bad"
                              : "info"
                        }
                      >
                        {o.status}
                      </Pill>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>

        <section aria-label="Agent and chat" className="min-w-0 space-y-4">
          <div className="rounded-xl border bg-card p-4">
            <h2 className="flex items-center gap-2 font-semibold">
              <Bot className="size-5 text-brand-gold" aria-hidden />
              The agent is listening
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              In a live room it hears the call. Here, type what a buyer says to try it.
            </p>
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                sendHeard(heard);
              }}
            >
              <Label htmlFor="heard" className="sr-only">
                What a buyer said
              </Label>
              <Input
                id="heard"
                className="h-11 text-base md:text-sm"
                placeholder="e.g. Need 2,000 stainless bottles under $3.20"
                value={heard}
                onChange={(e) => setHeard(e.target.value)}
                disabled={!live}
              />
              <Button type="submit" className="h-11" disabled={!live || !heard.trim()}>
                Hear
              </Button>
            </form>
            <div className="mt-2 flex flex-wrap gap-2">
              {EXAMPLES.map((x) => (
                <button
                  key={x}
                  type="button"
                  disabled={!live}
                  onClick={() => sendHeard(x)}
                  className="min-h-11 rounded-full bg-muted px-3 text-xs font-semibold disabled:opacity-50"
                >
                  {x}
                </button>
              ))}
            </div>
            {lastHeard && !lastHeard.ok ? (
              <p className="mt-2 text-sm text-danger" role="status">
                Didn't catch an item and quantity in "{lastHeard.text}". Try "need 500 hoodies".
              </p>
            ) : null}
          </div>

          {cards.length ? (
            cards.map((c) => <AgentCard key={c.id} card={c} quoteWaiting={quoteWaitingFor(c)} />)
          ) : (
            <Empty title="No supplier searches yet">
              When a buyer names an item and a quantity, the agent searches factories and posts the
              best options here.
            </Empty>
          )}

          <div className="rounded-xl border bg-card">
            <h2 className="border-b px-4 py-3 font-semibold">Chat</h2>
            <ol className="max-h-80 space-y-2 overflow-y-auto p-4 text-sm" aria-live="polite">
              {chatFeed.length ? (
                chatFeed.map((m) => (
                  <li
                    key={m.id}
                    className={cn(
                      "rounded-lg px-3 py-2",
                      m.kind === "system"
                        ? "bg-muted text-muted-foreground"
                        : m.kind === "agent"
                          ? "bg-accent text-accent-foreground"
                          : m.kind === "offer"
                            ? "border border-primary/30"
                            : "",
                    )}
                  >
                    <span className="font-semibold">{m.author}</span> {m.text}
                  </li>
                ))
              ) : (
                <li className="text-muted-foreground">No messages yet.</li>
              )}
            </ol>
            <form onSubmit={sendChat} className="flex gap-2 border-t p-3">
              <Label htmlFor="chat" className="sr-only">
                Message
              </Label>
              <Input
                id="chat"
                className="h-11 text-base md:text-sm"
                placeholder="Say something…"
                value={chat}
                onChange={(e) => setChat(e.target.value)}
              />
              <Button type="submit" className="h-11" aria-label="Send" disabled={!chat.trim()}>
                <Send className="size-4" />
              </Button>
            </form>
          </div>
          <SampleNote />
        </section>
      </div>

      {offer && lot ? (
        <div
          className="fixed inset-0 z-50 grid items-end sm:place-items-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="offer-title"
        >
          <button
            type="button"
            className="absolute inset-0 bg-overlay"
            aria-label="Close offer"
            onClick={() => setOffer(null)}
          />
          <form
            onSubmit={submitOffer}
            className="relative w-full rounded-t-2xl bg-card p-5 pb-[calc(20px+env(safe-area-inset-bottom))] sm:max-w-md sm:rounded-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 id="offer-title" className="font-display text-2xl font-extrabold">
                Make an offer
              </h2>
              <button
                type="button"
                onClick={() => setOffer(null)}
                className="grid size-11 place-items-center"
                aria-label="Close"
              >
                <X />
              </button>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {lot.title} · MOQ {count(lot.moq)}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="o-qty">Quantity</Label>
                <Input
                  id="o-qty"
                  inputMode="numeric"
                  className="mt-1.5 h-12 text-base"
                  value={offer.qty}
                  onChange={(e) => setOffer({ ...offer, qty: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="o-price">Price per {lot.unitLabel} ($)</Label>
                <Input
                  id="o-price"
                  inputMode="decimal"
                  className="mt-1.5 h-12 text-base"
                  value={offer.price}
                  onChange={(e) => setOffer({ ...offer, price: e.target.value })}
                />
              </div>
            </div>
            <p className="mt-3 text-sm">
              Total:{" "}
              <span className="font-semibold tabular-nums">
                {money((Number(offer.qty.replace(/,/g, "")) || 0) * (Number(offer.price) || 0))}
              </span>
            </p>
            <Button type="submit" className="mt-4 h-12 w-full text-base">
              Send offer
            </Button>
          </form>
        </div>
      ) : null}
    </div>
  );
}

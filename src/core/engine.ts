// Binds the domain to the HIL engine (src/core/hil.ts). Guardian rules, money stakes and impact previews live here.
import type { Engine, Finding, Impact } from "./hil.ts";
import { uid } from "./id.ts";
import { AGENTS } from "./agent.ts";
import { checkIngestUrl, names } from "./broadcast.ts";
import { count, money, tiersValid, totalOf, unitPriceOf } from "./pricing.ts";
import type { Audit, ChatMsg, Data, Req } from "./types.ts";

const nowIso = () => new Date().toISOString();
const f = (rule: string, ok: boolean, note: string): Finding => ({ rule, ok, note });

function sys(
  showId: string | undefined,
  author: string,
  text: string,
  kind: ChatMsg["kind"] = "system",
): ChatMsg[] {
  return showId ? [{ id: uid("m"), showId, author, text, kind, at: nowIso() }] : [];
}

export function makeEngine(org: string): Engine<Data, Req, Audit> {
  return {
    entry: (e) => ({ ...e, org }),
    actor: (a) => AGENTS[a] ?? a,
    reach: () => 1,
    humanOnly: (r) =>
      r.payload.kind === "quote.send" ||
      r.payload.kind === "offer.accept" ||
      r.payload.kind === "stream.restream",
    stakes: (r) =>
      r.payload.kind === "quote.send" || r.payload.kind === "offer.accept" ? "money" : undefined,

    impact(r, d): Impact | undefined {
      const p = r.payload;
      if (p.kind === "quote.send") {
        const q = d.quotes.find((x) => x.id === p.quoteId);
        if (!q) return undefined;
        return {
          summary: `${q.buyer} receives a binding quote for ${count(q.qty)} × ${q.item}`,
          changes: [
            {
              label: "Quote status",
              before: q.status === "awaiting_approval" ? "Draft" : q.status,
              after: "Sent to buyer",
            },
            {
              label: "Price at this quantity",
              before: "Not offered",
              after: `${money(unitPriceOf(q), true)} per unit`,
            },
            { label: "Order value if accepted", before: "$0", after: money(totalOf(q)) },
            { label: "Terms", before: "None", after: `${q.terms}, valid ${q.validDays} days` },
          ],
        };
      }
      if (p.kind === "offer.accept") {
        const o = d.offers.find((x) => x.id === p.offerId);
        const lot = o && d.lots.find((l) => l.id === o.lotId);
        if (!o || !lot) return undefined;
        return {
          summary: `${o.buyer} buys ${count(o.qty)} × ${lot.title}`,
          changes: [
            { label: "Units available", before: count(lot.units), after: count(lot.units - o.qty) },
            { label: "Order value", before: "$0", after: money(o.qty * o.unitPrice) },
          ],
        };
      }
      if (p.kind === "stream.restream") {
        const show = d.shows.find((x) => x.id === p.showId);
        if (!show) return undefined;
        const now = show.broadcast?.restreamIds ?? [];
        return {
          summary: `"${show.title}" goes out publicly on ${names(p.destinationIds, d)}`,
          changes: [
            {
              label: "Also streaming on",
              before: now.length ? names(now, d) : "Nowhere else",
              after: names(p.destinationIds, d),
            },
            {
              label: "Who can watch",
              before: "Buyers on The Renaissance",
              after: "Anyone on those platforms, plus the floor",
            },
          ],
        };
      }
      return undefined;
    },

    review(p, d): Finding[] {
      if (p.kind === "card.post") {
        const card = d.cards.find((c) => c.id === p.cardId);
        const show = card && d.shows.find((s) => s.id === card.showId);
        return [
          f(
            "card-exists",
            !!card,
            card ? "Sourcing card found" : "The sourcing card no longer exists",
          ),
          f(
            "ai-disclosed",
            !!show?.aiDisclosed,
            show?.aiDisclosed
              ? "The room was told an AI assistant is listening"
              : "Tell the room an AI assistant is listening before posting its findings",
          ),
        ];
      }
      if (p.kind === "quote.send") {
        const q = d.quotes.find((x) => x.id === p.quoteId);
        if (!q) return [f("quote-exists", false, "The quote no longer exists")];
        const show = q.showId ? d.shows.find((s) => s.id === q.showId) : undefined;
        const card = d.cards.find(
          (c) => c.showId === q.showId && c.options.some((o) => o.supplier === q.sourcedFrom),
        );
        const cost = card?.options.find((o) => o.supplier === q.sourcedFrom)?.unitPrice;
        const lowest = Math.min(...q.tiers.map((t) => t.unitPrice));
        return [
          f(
            "tiers",
            tiersValid(q.tiers, q.moq),
            tiersValid(q.tiers, q.moq)
              ? "Price tiers start at the MOQ and fall as quantity rises"
              : "Tiers must start at the MOQ and never rise with quantity",
          ),
          f(
            "moq",
            q.qty >= q.moq,
            q.qty >= q.moq
              ? `Quantity meets the ${count(q.moq)} MOQ`
              : `Quantity is below the ${count(q.moq)} MOQ`,
          ),
          f(
            "margin",
            cost === undefined || lowest > cost,
            cost === undefined
              ? "No sourced cost to compare"
              : lowest > cost
                ? `Lowest tier ${money(lowest, true)} is above the factory price ${money(cost, true)}`
                : `Lowest tier ${money(lowest, true)} is at or below the factory price ${money(cost, true)}: this loses money`,
          ),
          f(
            "terms",
            q.terms.trim().length > 0,
            q.terms.trim() ? `Terms: ${q.terms}` : "Payment terms are missing",
          ),
          f(
            "ai-disclosed",
            !show || show.aiDisclosed,
            !show || show.aiDisclosed
              ? "AI involvement disclosed in the session"
              : "The session never disclosed the AI assistant",
          ),
        ];
      }
      if (p.kind === "offer.accept" || p.kind === "offer.counter") {
        const o = d.offers.find((x) => x.id === p.offerId);
        const lot = o && d.lots.find((l) => l.id === o.lotId);
        if (!o || !lot) return [f("offer-exists", false, "The offer or lot no longer exists")];
        const price = p.kind === "offer.counter" ? p.unitPrice : o.unitPrice;
        return [
          f(
            "open",
            o.status === "open",
            o.status === "open" ? "Offer is still open" : `Offer is already ${o.status}`,
          ),
          f(
            "floor",
            price >= lot.floorPrice,
            price >= lot.floorPrice
              ? `${money(price, true)} is at or above your ${money(lot.floorPrice, true)} floor`
              : `${money(price, true)} is below your ${money(lot.floorPrice, true)} floor`,
          ),
          f(
            "stock",
            o.qty <= lot.units,
            o.qty <= lot.units
              ? `${count(lot.units)} units in stock`
              : `Only ${count(lot.units)} units in stock`,
          ),
          ...(p.kind === "offer.accept"
            ? [
                f(
                  "moq",
                  o.qty >= lot.moq,
                  o.qty >= lot.moq
                    ? `Meets the ${count(lot.moq)} MOQ`
                    : `Below the ${count(lot.moq)} MOQ`,
                ),
              ]
            : []),
        ];
      }
      if (p.kind === "stream.restream") {
        const show = d.shows.find((x) => x.id === p.showId);
        if (!show) return [f("show-exists", false, "The show no longer exists")];
        const dests = p.destinationIds.map((id) => d.destinations.find((x) => x.id === id));
        const missing = dests.filter((x) => !x).length;
        const bad = dests.filter((x) => x && checkIngestUrl(x.url) !== null).map((x) => x?.label);
        const noKey = dests.filter((x) => x && !x.keyHint).map((x) => x?.label);
        return [
          f(
            "live",
            show.status === "live",
            show.status === "live" ? "The show is live" : "Start the show before restreaming it",
          ),
          f(
            "feed",
            !!show.broadcast?.sourceLive,
            show.broadcast?.sourceLive
              ? "Your feed is arriving"
              : "Connect Zoom, OBS or your camera first: there is nothing to restream yet",
          ),
          f(
            "ai-disclosed",
            show.aiDisclosed,
            show.aiDisclosed
              ? "The room was told an AI assistant is listening"
              : "Tell the room an AI assistant is listening before broadcasting publicly",
          ),
          f(
            "destinations",
            p.destinationIds.length > 0 && missing === 0,
            p.destinationIds.length === 0
              ? "Pick at least one platform"
              : missing
                ? "A platform was removed after this was proposed"
                : `${p.destinationIds.length} platform${p.destinationIds.length === 1 ? "" : "s"} picked`,
          ),
          f(
            "ingest-urls",
            bad.length === 0,
            bad.length === 0
              ? "Every stream URL is RTMP(S) to a public host"
              : `Fix the stream URL for ${bad.join(", ")}`,
          ),
          f(
            "stream-keys",
            noKey.length === 0,
            noKey.length === 0
              ? "Every platform has a stream key"
              : `Add a stream key for ${noKey.join(", ")}`,
          ),
        ];
      }
      return [];
    },

    apply(r, d) {
      const p = r.payload;
      const by = r.decision?.by ?? "Policy";
      if (p.kind === "card.post") {
        const card = d.cards.find((c) => c.id === p.cardId);
        if (!card) return { data: d };
        const best = card.options[0];
        return {
          data: {
            ...d,
            cards: d.cards.map((c) => (c.id === card.id ? { ...c, posted: true } : c)),
            chat: [
              ...d.chat,
              ...sys(
                card.showId,
                "Sourcing agent",
                `${card.options.length} factory options for ${count(card.ask.qty)} × ${card.ask.item}. Price to beat: ${money(card.priceToBeat, true)} per unit${best ? ` (${best.location}, ${best.leadDays}-day lead)` : ""}.`,
                "agent",
              ),
            ],
          },
        };
      }
      if (p.kind === "quote.send") {
        const q = d.quotes.find((x) => x.id === p.quoteId);
        if (!q) return { data: d };
        return {
          data: {
            ...d,
            quotes: d.quotes.map((x) => (x.id === q.id ? { ...x, status: "sent" as const } : x)),
            chat: [
              ...d.chat,
              ...sys(
                q.showId,
                "System",
                `Quote ${q.number} sent to ${q.buyer} (approved by ${by}).`,
              ),
            ],
          },
          createdId: q.id,
        };
      }
      if (p.kind === "offer.accept" || p.kind === "offer.counter") {
        const o = d.offers.find((x) => x.id === p.offerId);
        if (!o) return { data: d };
        const accepted = p.kind === "offer.accept";
        return {
          data: {
            ...d,
            offers: d.offers.map((x) =>
              x.id === o.id
                ? {
                    ...x,
                    status: accepted ? ("accepted" as const) : ("countered" as const),
                    counterPrice: accepted ? undefined : p.unitPrice,
                  }
                : x,
            ),
            lots: accepted
              ? d.lots.map((l) => (l.id === o.lotId ? { ...l, units: l.units - o.qty } : l))
              : d.lots,
            chat: [
              ...d.chat,
              ...sys(
                o.showId,
                "System",
                accepted
                  ? `Offer accepted: ${count(o.qty)} units for ${o.buyer}.`
                  : `Counter-offer to ${o.buyer}: ${money(p.unitPrice, true)} per unit.`,
              ),
            ],
          },
        };
      }
      if (p.kind === "stream.restream") {
        const show = d.shows.find((x) => x.id === p.showId);
        if (!show?.broadcast) return { data: d };
        const ids = [...new Set([...show.broadcast.restreamIds, ...p.destinationIds])];
        return {
          data: {
            ...d,
            shows: d.shows.map((x) =>
              x.id === show.id && x.broadcast
                ? { ...x, broadcast: { ...x.broadcast, restreamIds: ids } }
                : x,
            ),
            chat: [
              ...d.chat,
              ...sys(
                show.id,
                "System",
                `This show is now also streaming on ${names(ids, d)}${show.broadcast.demo ? " (demo: nothing is sent until LiveKit is connected)" : ""}. Approved by ${by}.`,
              ),
            ],
          },
        };
      }
      return { data: d };
    },
  };
}

// The sourcing agent and the deal desk. They only ever PROPOSE: every change goes through the HIL engine.
import { makeRequest } from "./hil.ts";
import { uid } from "./id.ts";
import { SUPPLIER_CATALOG } from "./mock.ts";
import { money, round4 } from "./pricing.ts";
import type {
  Data,
  Offer,
  Quote,
  Req,
  SourcingAsk,
  SourcingCard,
  SupplierOption,
} from "./types.ts";

export const AGENTS: Record<string, string> = {
  sourcing: "Sourcing agent",
  deal: "Deal desk",
  guardian: "Guardian",
  producer: "Producer",
};

const WORD_NUM = /(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k|thousand)?\b/i;

/** Hear a buyer's ask in plain words: "need 2,000 stainless bottles under $3.20". Null if no item or quantity. */
export function parseAsk(text: string): SourcingAsk | null {
  const lower = text.toLowerCase();
  const entry = SUPPLIER_CATALOG.find((e) =>
    e.keywords.some((k) => new RegExp(`\\b${k}\\b`).test(lower)),
  );
  const priceMatch = lower.match(/\$\s?(\d+(?:\.\d+)?)/);
  const withoutPrice = priceMatch ? lower.replace(priceMatch[0], " ") : lower;
  const qtyMatch = withoutPrice.match(WORD_NUM);
  if (!entry || !qtyMatch?.[1]) return null;
  let qty = Number(qtyMatch[1].replace(/,/g, ""));
  if (qtyMatch[2]) qty *= 1000;
  if (!Number.isFinite(qty) || qty <= 0) return null;
  const words = withoutPrice
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const at = words.findIndex((w) => entry.keywords.includes(w));
  const STOP = new Set([
    "need",
    "needs",
    "want",
    "looking",
    "for",
    "of",
    "units",
    "unit",
    "pcs",
    "pieces",
    "at",
    "under",
    "around",
    "about",
    "we",
    "i",
    "a",
    "an",
    "the",
    "k",
    "thousand",
    "some",
    "get",
    "me",
    "us",
    "can",
    "you",
    "source",
    "find",
    "quote",
  ]);
  const lead: string[] = [];
  for (let i = at - 1; i >= 0 && lead.length < 2; i--) {
    const w = words[i] ?? "";
    if (STOP.has(w) || /\d/.test(w)) break;
    lead.unshift(w);
  }
  const item = [...lead, words[at] ?? entry.keywords[0] ?? "item"].join(" ");
  const targetPrice = priceMatch?.[1] ? Number(priceMatch[1]) : undefined;
  return { item: item.charAt(0).toUpperCase() + item.slice(1), qty: Math.round(qty), targetPrice };
}

/** Mock Accio search over the sample catalog. The live adapter returns the same shape from the user's agent. */
export function searchSuppliers(ask: SourcingAsk): SupplierOption[] {
  const lower = ask.item.toLowerCase();
  const entry = SUPPLIER_CATALOG.find((e) => e.keywords.some((k) => lower.includes(k)));
  return (entry?.options ?? [])
    .map((o) => ({ ...o, id: uid("sup") }))
    .sort((a, b) => a.unitPrice - b.unitPrice);
}

export function makeCard(
  showId: string,
  ask: SourcingAsk,
  options: SupplierOption[],
  at: string,
): SourcingCard | null {
  const best = options[0];
  if (!best) return null;
  return { id: uid("card"), showId, ask, options, priceToBeat: best.unitPrice, posted: false, at };
}

/** Draft a resale quote on top of the best factory price: tiered, MOQ from the supplier, Net 30. */
export function draftQuote(
  card: SourcingCard,
  seller: string,
  buyer: string,
  n: number,
  at: string,
): Quote {
  const best = card.options[0];
  const base = best?.unitPrice ?? card.priceToBeat;
  const moq = Math.max(best?.moq ?? 1, Math.min(card.ask.qty, best?.moq ?? card.ask.qty));
  const list = round4(base * 1.22);
  const tiers = [
    { minQty: moq, unitPrice: list },
    { minQty: Math.max(moq * 2, Math.round(card.ask.qty / 2)), unitPrice: round4(base * 1.18) },
    { minQty: Math.max(moq * 4, card.ask.qty), unitPrice: round4(base * 1.15) },
  ].filter((t, i, a) => i === 0 || t.minQty > (a[i - 1]?.minQty ?? 0));
  return {
    id: uid("q"),
    number: `Q-${1000 + n}`,
    showId: card.showId,
    buyer,
    seller,
    item: card.ask.item,
    qty: Math.max(card.ask.qty, moq),
    tiers,
    moq,
    terms: "Net 30",
    validDays: 14,
    sample: "none",
    status: "awaiting_approval",
    createdAt: at,
    sourcedFrom: best?.supplier,
  };
}

export function postCardRequest(card: SourcingCard): Req {
  return makeRequest({
    agent: "sourcing",
    title: `Show ${card.options.length} factory options for ${card.ask.item} to the room`,
    risk: "low",
    payload: { kind: "card.post", cardId: card.id },
    reach: 1,
    compliance: [],
  });
}

export function sendQuoteRequest(q: Quote): Req {
  return makeRequest({
    agent: "deal",
    title: `Send quote ${q.number} to ${q.buyer}: ${q.qty.toLocaleString("en-US")} × ${q.item}`,
    risk: "high",
    payload: { kind: "quote.send", quoteId: q.id },
    reach: 1,
    compliance: [],
  });
}

/** Deal desk reads a live offer: accept at or above the floor, otherwise counter at the floor. */
export function answerOffer(offer: Offer, data: Data): Req | null {
  const lot = data.lots.find((l) => l.id === offer.lotId);
  if (!lot) return null;
  if (offer.unitPrice >= lot.floorPrice && offer.qty >= lot.moq) {
    return makeRequest({
      agent: "deal",
      title: `Accept ${offer.buyer}'s offer: ${offer.qty.toLocaleString("en-US")} × ${lot.title} at ${money(offer.unitPrice, true)}`,
      risk: "high",
      payload: { kind: "offer.accept", offerId: offer.id },
      reach: 1,
      compliance: [],
    });
  }
  return makeRequest({
    agent: "deal",
    title: `Counter ${offer.buyer} at ${money(lot.floorPrice, true)} per ${lot.unitLabel}`,
    risk: "medium",
    payload: { kind: "offer.counter", offerId: offer.id, unitPrice: lot.floorPrice },
    reach: 1,
    compliance: [],
  });
}

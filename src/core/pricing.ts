// Quote maths. Pure.
import type { PriceTier, Quote } from "./types.ts";

/** The tier that applies to a quantity: the highest minimum the quantity reaches, else the first tier. */
export function tierFor(tiers: PriceTier[], qty: number): PriceTier | undefined {
  const sorted = [...tiers].sort((a, b) => a.minQty - b.minQty);
  let hit = sorted[0];
  for (const t of sorted) if (qty >= t.minQty) hit = t;
  return hit;
}

export const unitPriceOf = (q: Pick<Quote, "tiers" | "qty">) =>
  tierFor(q.tiers, q.qty)?.unitPrice ?? 0;
export const totalOf = (q: Pick<Quote, "tiers" | "qty">) => round2(unitPriceOf(q) * q.qty);
export const round2 = (n: number) => Math.round(n * 100) / 100;
export const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

/** Unit prices under $1 keep three decimals so packaging quotes read correctly. */
export function money(n: number, unit = false): string {
  const digits = unit && Math.abs(n) < 1 ? 3 : 2;
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export const count = (n: number) => n.toLocaleString("en-US");

/** Tiers must start at the MOQ and never get more expensive as quantity rises. */
export function tiersValid(tiers: PriceTier[], moq: number): boolean {
  if (!tiers.length) return false;
  const s = [...tiers].sort((a, b) => a.minQty - b.minQty);
  if ((s[0]?.minQty ?? 0) > moq) return false;
  return s.every(
    (t, i) => t.unitPrice > 0 && (i === 0 || t.unitPrice <= (s[i - 1]?.unitPrice ?? Infinity)),
  );
}

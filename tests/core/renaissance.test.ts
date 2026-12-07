// node --test tests/core/*.test.ts — The Renaissance domain contract.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAsk } from "../../src/core/agent.ts";
import { tierFor, tiersValid, totalOf } from "../../src/core/pricing.ts";
import { fresh, isState, reducer, type State } from "../../src/core/state.ts";

const org = (s: State) => s.orgs[s.orgId]!;
const pendingOf = (s: State, kind: string) =>
  org(s).requests.filter((r) => r.status === "pending" && r.payload.kind === kind);

test("parseAsk hears item, quantity and target price", () => {
  const a = parseAsk("We need 2,000 stainless bottles under $3.20 each");
  assert.ok(a);
  assert.equal(a.qty, 2000);
  assert.equal(a.targetPrice, 3.2);
  assert.match(a.item.toLowerCase(), /bottles/);
  assert.equal(parseAsk("10k compostable cups")?.qty, 10000);
  assert.equal(parseAsk("hello everyone"), null);
  assert.equal(parseAsk("need some gloves"), null, "no quantity, no search");
});

test("price tiers: applied by quantity and validated", () => {
  const tiers = [
    { minQty: 500, unitPrice: 3 },
    { minQty: 1000, unitPrice: 2.8 },
  ];
  assert.equal(tierFor(tiers, 700)?.unitPrice, 3);
  assert.equal(tierFor(tiers, 1500)?.unitPrice, 2.8);
  assert.equal(totalOf({ tiers, qty: 1000 }), 2800);
  assert.ok(tiersValid(tiers, 500));
  assert.ok(
    !tiersValid(
      [
        { minQty: 500, unitPrice: 2 },
        { minQty: 1000, unitPrice: 2.5 },
      ],
      500,
    ),
    "prices may not rise",
  );
  assert.ok(!tiersValid([{ minQty: 800, unitPrice: 2 }], 500), "first tier must reach the MOQ");
});

test("fresh demo: the open offer gets a human-gated accept, nothing applied yet", () => {
  const s = fresh();
  const acc = pendingOf(s, "offer.accept");
  assert.equal(acc.length, 1);
  assert.equal(acc[0]?.gate, "human");
  assert.equal(acc[0]?.stakes, "money");
  assert.ok(acc[0]?.impact?.changes.length);
  assert.ok(isState(JSON.parse(JSON.stringify(s))));
  assert.ok(!isState({ ...s, version: 0 }), "stale storage is rejected");
});

test("listening: agent posts the card automatically, but the quote waits for a human", () => {
  let s = fresh();
  s = reducer(s, {
    type: "listen",
    showId: "show_live",
    text: "Need 2,000 nitrile gloves under $3.50",
  });
  const card = org(s).data.cards.at(-1);
  assert.ok(card?.posted, "low-risk card is auto-approved by policy and posted");
  assert.ok(org(s).data.chat.some((m) => m.kind === "agent"));
  const send = pendingOf(s, "quote.send");
  assert.equal(send.length, 1);
  assert.ok(
    send[0]!.compliance.every((f) => f.ok),
    JSON.stringify(send[0]!.compliance),
  );
  const quote = org(s).data.quotes.at(-1)!;
  assert.equal(quote.status, "awaiting_approval");
  // High stakes: approving without a note does nothing
  const noNote = reducer(s, { type: "approve", id: send[0]!.id });
  assert.equal(org(noNote).data.quotes.at(-1)!.status, "awaiting_approval");
  s = reducer(s, { type: "approve", id: send[0]!.id, note: "Margin checked" });
  assert.equal(org(s).data.quotes.at(-1)!.status, "sent");
  assert.ok(org(s).audit.some((e) => e.action === "approved" && e.org === s.orgId));
});

test("listening to chatter does nothing and says so", () => {
  const s = reducer(fresh(), { type: "listen", showId: "show_live", text: "great show tonight" });
  assert.equal(s.lastHeard?.ok, false);
  assert.equal(org(s).data.cards.length, 0);
});

test("an offer below the floor gets a counter at the floor, never an accept", () => {
  let s = fresh();
  s = reducer(s, {
    type: "offer",
    showId: "show_live",
    lotId: "lot_gloves",
    qty: 500,
    unitPrice: 2,
  });
  const counter = pendingOf(s, "offer.counter").at(-1);
  assert.ok(counter && counter.payload.kind === "offer.counter");
  assert.equal(counter.payload.unitPrice, 3.4);
  assert.equal(counter.risk, "medium");
  s = reducer(s, { type: "approve", id: counter.id });
  assert.equal(org(s).data.offers.at(-1)?.status, "countered");
});

test("Guardian locks a quote that would sell below the factory price", () => {
  let s = fresh();
  s = reducer(s, { type: "listen", showId: "show_live", text: "1,000 nitrile gloves" });
  const q = org(s);
  const quote = q.data.quotes.at(-1)!;
  // Simulate an edit that drops the price under cost, then re-run Guardian through the engine (disclose triggers recheck)
  s = {
    ...s,
    orgs: {
      ...s.orgs,
      [s.orgId]: {
        ...q,
        data: {
          ...q.data,
          quotes: q.data.quotes.map((x) =>
            x.id === quote.id ? { ...x, tiers: [{ minQty: x.moq, unitPrice: 1 }] } : x,
          ),
        },
      },
    },
  };
  s = reducer(s, { type: "disclose", showId: "show_live" });
  const send = pendingOf(s, "quote.send").at(-1)!;
  assert.ok(send.compliance.some((f) => f.rule === "margin" && !f.ok));
  const after = reducer(s, { type: "approve", id: send.id, note: "try anyway" });
  assert.equal(
    org(after).data.quotes.find((x) => x.id === quote.id)!.status,
    "awaiting_approval",
    "failed Guardian check locks Approve",
  );
});

test("workspaces are isolated", () => {
  let s = fresh();
  s = reducer(s, { type: "listen", showId: "show_live", text: "Need 2,000 nitrile gloves" });
  const other = Object.keys(s.orgs).find((k) => k !== s.orgId)!;
  assert.equal(s.orgs[other]!.data.cards.length, 0);
  s = reducer(s, { type: "switchOrg", orgId: other });
  assert.equal(org(s).data.cards.length, 0);
});

test("buyer accepts only a sent quote; samples once", () => {
  let s = fresh();
  s = reducer(s, { type: "buyerQuote", quoteId: "q_100", decision: "accepted" });
  assert.equal(org(s).data.quotes.find((x) => x.id === "q_100")?.status, "accepted");
  s = reducer(s, { type: "requestSample", quoteId: "q_101" });
  assert.equal(org(s).data.quotes.find((x) => x.id === "q_101")?.sample, "requested");
});

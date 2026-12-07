// node --test osa-kit/tests/hil.test.ts  (Node 22.6+ strips types)
// Copy to tests/core/hil.test.ts in a new project and keep it green: it guards the approval contract.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  approve,
  canApprove,
  deny,
  humanGated,
  intake,
  makeRequest,
  recheck,
  requestChanges,
  type AuditEntry,
  type Engine,
  type Queue,
  type Request,
} from "../../src/core/hil.ts";

type P = { kind: "tag" | "send"; n: number; consent?: boolean };
type D = { log: string[] };
type R = Request<P>;
const eng: Engine<D, R> = {
  apply: (r, d) => ({
    data: { log: [...d.log, `${r.payload.kind}:${r.payload.n}`] },
    createdId: d.log.length,
  }),
  review: (p) => [{ rule: "consent", ok: p.consent !== false, note: "" }],
  entry: (e) => e,
  followUps: (r) =>
    r.payload.kind === "tag" && r.payload.n === 1
      ? [
          makeRequest({
            agent: "a",
            title: "send",
            risk: "high",
            payload: { kind: "send", n: 2 },
            reach: 5,
            compliance: [],
          }),
        ]
      : [],
};
const q0 = (): Queue<D, R> => ({
  data: { log: [] },
  requests: [],
  audit: [],
  policy: {
    autoApprove: { low: true, medium: false },
    maxReachWithoutReview: 100,
    agentsEnabled: {},
  },
});
const req = (risk: "low" | "medium" | "high", payload: P, reach = 5) =>
  makeRequest<P>({ agent: "a", title: `${risk}`, risk, payload, reach, compliance: [] });

test("low risk auto-approves and chains a follow-up, which waits for a human", () => {
  const q = intake(q0(), [req("low", { kind: "tag", n: 1 })], eng);
  assert.equal(q.requests.find((r) => r.payload.kind === "tag")?.status, "auto_approved");
  assert.equal(q.requests.find((r) => r.payload.kind === "send")?.status, "pending");
});

test("high risk is never auto-approved, even if policy says so", () => {
  const q = { ...q0(), policy: { ...q0().policy, autoApprove: { low: true, medium: true } } };
  assert.equal(
    intake(q, [req("high", { kind: "send", n: 9 })], eng).requests[0]?.status,
    "pending",
  );
});

test("reach above the limit goes to a human", () => {
  assert.equal(
    intake(q0(), [req("low", { kind: "tag", n: 3 }, 500)], eng).requests[0]?.status,
    "pending",
  );
});

test("a failed Guardian check locks approve on high risk", () => {
  const q = intake(q0(), [req("high", { kind: "send", n: 1, consent: false })], eng);
  const r = q.requests[0]!;
  assert.equal(canApprove(r), false);
  assert.equal(approve(q, r.id, "me", eng, "ok").requests[0]?.status, "pending");
});

test("high risk needs a note; deny needs a reason; both are audited", () => {
  const q = intake(q0(), [req("high", { kind: "send", n: 1 })], eng);
  const id = q.requests[0]!.id;
  assert.equal(approve(q, id, "me", eng).requests[0]?.status, "pending");
  assert.equal(approve(q, id, "me", eng, "   ").requests[0]?.status, "pending");
  assert.equal(approve(q, id, "me", eng, "checked list").requests[0]?.status, "approved");
  assert.equal(deny(q, id, "me", " ", eng).requests[0]?.status, "pending");
  const d = deny(q, id, "me", "wrong list", eng);
  assert.equal(d.requests[0]?.status, "denied");
  assert.match(d.audit[0]!.detail, /wrong list/);
});

test("only pending requests can be decided: no deny or revise after approval", () => {
  const q = intake(q0(), [req("medium", { kind: "tag", n: 4 })], eng);
  const id = q.requests[0]!.id;
  const a = approve(q, id, "me", eng);
  assert.equal(a.requests.find((r) => r.id === id)?.status, "approved");
  assert.equal(deny(a, id, "me", "too late", eng), a);
  assert.equal(requestChanges(a, id, "me", "smaller", eng), a);
  assert.equal(approve(a, id, "me", eng), a);
});

test("request changes closes the old request and queues revision 2", () => {
  const q = intake(q0(), [req("medium", { kind: "tag", n: 7 })], eng);
  const c = requestChanges(q, q.requests[0]!.id, "me", "smaller list", eng);
  assert.equal(c.requests.filter((r) => r.status === "pending")[0]?.revision, 2);
  assert.ok(c.requests.some((r) => r.status === "changes_requested"));
  assert.equal(requestChanges(q, q.requests[0]!.id, "me", "  ", eng), q);
});

test("app-specific request and audit fields survive every transition (v2 generics)", () => {
  type TR = R & { tenant: string; why: string };
  type TA = AuditEntry & { tenant: string };
  const teng: Engine<D, TR, TA> = {
    apply: eng.apply,
    review: eng.review,
    entry: (e) => ({ ...e, tenant: "t1" }),
    actor: (a) => `Agent ${a}`,
    reach: () => 42,
  };
  const tq: Queue<D, TR, TA> = { ...q0(), requests: [], audit: [] };
  const r: TR = { ...req("medium", { kind: "tag", n: 5 }), tenant: "t1", why: "because" };
  const q = intake(tq, [r], teng);
  assert.equal(q.requests[0]?.tenant, "t1");
  assert.equal(q.requests[0]?.reach, 42);
  assert.ok(q.audit.every((e) => e.tenant === "t1"));
  assert.ok(q.audit.some((e) => e.actor === "Agent a"));
  const c = requestChanges(q, q.requests[0]!.id, "me", "again", teng);
  assert.equal(c.requests.find((x) => x.revision === 2)?.why, "because");
});

test("intake with nothing to route returns the same queue (no re-render or save)", () => {
  const q = q0();
  assert.equal(intake(q, [], eng), q);
  const off = { ...q0(), policy: { ...q0().policy, agentsEnabled: { a: false } } };
  assert.equal(intake(off, [req("low", { kind: "tag", n: 1 })], eng), off);
});

test("v3: a human-gated request is never auto-approved at any tier, and a failed check locks Approve", () => {
  const geng: Engine<D, R> = { ...eng, humanOnly: (r) => r.payload.kind === "send" };
  const open = {
    ...q0(),
    policy: {
      ...q0().policy,
      autoApprove: { low: true, medium: true },
      maxReachWithoutReview: 1e9,
    },
  };
  const q = intake(
    open,
    [req("low", { kind: "send", n: 1 }), req("low", { kind: "tag", n: 3 })],
    geng,
  );
  const send = q.requests.find((r) => r.payload.kind === "send")!;
  assert.equal(send.status, "pending");
  assert.equal(send.gate, "human");
  assert.ok(humanGated(send));
  assert.equal(q.requests.find((r) => r.payload.kind === "tag")?.status, "auto_approved");
  const bad = intake(open, [req("medium", { kind: "send", n: 2, consent: false })], geng);
  const b = bad.requests[0]!;
  assert.equal(canApprove(b), false);
  assert.equal(approve(bad, b.id, "me", geng), bad);
  // A human can still approve a gated low-risk request that passes its checks, without a note.
  assert.equal(
    approve(q, send.id, "me", geng).requests.find((r) => r.id === send.id)?.status,
    "approved",
  );
});

// v3.1 (2026-10-03, Agent Office): an approval is bound to the exact payload it approved.
test("approval records the canonical payload; approvedFor refuses any other payload", async () => {
  const { approvedFor, canonical } = await import("../../src/core/hil.ts");
  let q = intake(q0(), [req("high", { kind: "send", n: 42 })], eng);
  const id = q.requests[0]!.id;
  assert.equal(
    approvedFor(q.requests[0]!, { kind: "send", n: 42 }),
    false,
    "pending is never approved",
  );
  q = approve(q, id, "Mamba", eng, "checked CI");
  const r = q.requests.find((x) => x.id === id)!;
  assert.equal(r.decision?.approved, canonical({ kind: "send", n: 42 }));
  assert.equal(approvedFor(r, { n: 42, kind: "send" }), true, "key order does not matter");
  assert.equal(approvedFor(r, { kind: "send", n: 43 }), false, "another target is refused");
  assert.equal(
    approvedFor(r, { kind: "send", n: 42, consent: false }),
    false,
    "an added field is refused",
  );
  assert.equal(
    approvedFor({ ...r, decision: { by: "Mamba", at: "x" } }, { kind: "send", n: 42 }),
    false,
    "no recorded payload, no execution",
  );
});

test("auto-approvals record their payload too; denied requests are never approvedFor", async () => {
  const { approvedFor } = await import("../../src/core/hil.ts");
  const q = intake(q0(), [req("low", { kind: "tag", n: 7 })], eng);
  const auto = q.requests.find((x) => x.payload.n === 7)!;
  assert.equal(auto.status, "auto_approved");
  assert.equal(approvedFor(auto, { kind: "tag", n: 7 }), true);
  const q2 = intake(q0(), [req("medium", { kind: "tag", n: 8 })], eng);
  const denied = deny(q2, q2.requests[0]!.id, "Mamba", "not now", eng).requests[0]!;
  assert.equal(approvedFor(denied, { kind: "tag", n: 8 }), false);
});

test("v3.2: apply() sees the decision, so a domain can record who approved (human and Policy)", () => {
  type P = { kind: "sign" };
  type R = Request<P>;
  const seen: (string | undefined)[] = [];
  type D = { signedBy?: string | undefined };
  const eng: Engine<D, R> = {
    apply: (r, d) => {
      seen.push(r.decision?.by);
      return { data: { ...d, signedBy: r.decision?.by } };
    },
    review: () => [],
    entry: (e) => e,
  };
  const policy = {
    autoApprove: { low: true, medium: false },
    maxReachWithoutReview: 10,
    agentsEnabled: {},
  };
  const mk = (risk: "low" | "high") =>
    makeRequest<P>({
      agent: "a",
      title: "t",
      risk,
      payload: { kind: "sign" },
      reach: 1,
      compliance: [],
    });
  const empty = (): Queue<D, R> => ({ data: {}, requests: [], audit: [], policy });
  const auto = intake(empty(), [mk("low")], eng);
  assert.equal(auto.data.signedBy, "Policy");
  const q = intake(empty(), [mk("high")], eng);
  const done = approve(q, q.requests[0]?.id ?? "", "CFO", eng, "Signed");
  assert.equal(done.data.signedBy, "CFO");
  assert.deepEqual(seen, ["Policy", "CFO"]);
});

test("v3.3: an auto-approval re-runs Guardian on what's pending; recheck() does it for outside data changes", async () => {
  const { recheck } = await import("../../src/core/hil.ts");
  type BP = { kind: "spend"; usd: number };
  type BR = Request<BP>;
  type BD = { left: number };
  const budget: Engine<BD, BR> = {
    apply: (r, d) => ({ data: { left: d.left - r.payload.usd } }),
    review: (p, d) => [{ rule: "budget", ok: p.usd <= d.left, note: `${d.left} left` }],
    entry: (e) => e,
  };
  const policy = {
    autoApprove: { low: true, medium: false },
    maxReachWithoutReview: 10,
    agentsEnabled: {},
  };
  const spend = (risk: "low" | "medium", usd: number) =>
    makeRequest<BP>({
      agent: "a",
      title: `${usd}`,
      risk,
      payload: { kind: "spend", usd },
      reach: 1,
      compliance: [],
    });
  // The medium request is queued first, while 10 is left; the low one is auto-approved after it and spends 8.
  const q = intake<BD, BR, AuditEntry, Queue<BD, BR>>(
    { data: { left: 10 }, requests: [], audit: [], policy },
    [spend("medium", 5), spend("low", 8)],
    budget,
  );
  assert.equal(q.data.left, 2);
  const waiting = q.requests.find((r) => r.status === "pending");
  assert.equal(
    waiting?.compliance[0]?.ok,
    false,
    "the pending request sees the money the auto-approval spent",
  );
  // Outside the HIL (an engine refund lands): recheck re-runs Guardian, and Approve unlocks.
  const refunded = recheck({ ...q, data: { left: 20 } }, budget);
  assert.equal(refunded.requests.find((r) => r.status === "pending")?.compliance[0]?.ok, true);
  const none = q0();
  assert.equal(recheck(none, eng), none, "nothing pending: same object, no re-render");
});

test("v3.4: money stakes reach a person at every tier, need a note and an impact preview, and must still hold at execution", async () => {
  const { stillHolds, needsNote } = await import("../../src/core/hil.ts");
  type MP = { kind: "pay"; usd: number };
  type MR = Request<MP>;
  type MD = { balance: number };
  const withImpact = (preview: boolean): Engine<MD, MR> => ({
    apply: (r, d) => ({ data: { balance: d.balance - r.payload.usd } }),
    review: () => [],
    entry: (e) => e,
    stakes: () => "money",
    ...(preview
      ? {
          impact: (r: MR, d: MD) => ({
            summary: `Pay $${r.payload.usd}`,
            changes: [
              { label: "Balance", before: `$${d.balance}`, after: `$${d.balance - r.payload.usd}` },
            ],
          }),
        }
      : {}),
  });
  const open = {
    autoApprove: { low: true, medium: true },
    maxReachWithoutReview: 100,
    agentsEnabled: {},
  };
  const pay = makeRequest<MP>({
    agent: "a",
    title: "pay",
    risk: "low",
    payload: { kind: "pay", usd: 30 },
    reach: 1,
    compliance: [],
  });
  const q = intake<MD, MR, AuditEntry, Queue<MD, MR>>(
    { data: { balance: 100 }, requests: [], audit: [], policy: open },
    [pay],
    withImpact(true),
  );
  const r = q.requests[0];
  assert.ok(r);
  assert.equal(
    r.status,
    "pending",
    "low risk with every switch on still waits: money is a person's call",
  );
  assert.equal(r.stakes, "money");
  assert.deepEqual(r.impact?.changes[0], { label: "Balance", before: "$100", after: "$70" });
  assert.equal(needsNote(r), true);
  assert.equal(approve(q, r.id, "CFO", withImpact(true)), q, "no note, no approval");
  const done = approve(q, r.id, "CFO", withImpact(true), "Invoice 118 checked");
  const approved = done.requests[0];
  assert.ok(approved);
  // Executing against the data the approval saw is fine...
  assert.equal(stillHolds(approved, q.data, withImpact(true)), true);
  // ...but if the balance moved since, the preview the CFO approved is no longer what would happen.
  assert.equal(stillHolds(approved, { balance: 40 }, withImpact(true)), false);
  // Without an impact hook, Guardian locks Approve.
  const blind = intake<MD, MR, AuditEntry, Queue<MD, MR>>(
    { data: { balance: 100 }, requests: [], audit: [], policy: open },
    [pay],
    withImpact(false),
  );
  const b = blind.requests[0];
  assert.ok(b);
  assert.deepEqual(
    b.compliance.filter((f) => !f.ok).map((f) => f.rule),
    ["impact"],
  );
  assert.equal(canApprove(b), false);
});

// Answerline (2026-10-10): a medium-risk FAQ answer that recited an SSN failed Guardian but stayed approvable,
// because only high-risk or human-gated requests lock on a failed check. Domains lock blocking findings at any
// tier by returning true from humanOnly(r, data) when one fails; the engine re-evaluates it on every re-check.
test("humanOnly(r, data) can gate a medium request on a blocking finding, and lifts when the data clears it", () => {
  type BP = { kind: "faq"; text: string };
  type BD = { banned: string[] };
  type BR = Request<BP>;
  const blocking = (p: BP, d: BD) => d.banned.some((w) => p.text.includes(w));
  const beng: Engine<BD, BR> = {
    apply: (_r, d) => ({ data: d }),
    review: (p, d) => [{ rule: "no-records", ok: !blocking(p, d), note: "" }],
    entry: (e) => e,
    humanOnly: (r, d) => blocking(r.payload, d),
  };
  const q: Queue<BD, BR> = {
    data: { banned: ["SSN"] },
    requests: [],
    audit: [],
    policy: {
      autoApprove: { low: true, medium: true },
      maxReachWithoutReview: 100,
      agentsEnabled: {},
    },
  };
  const bad = makeRequest<BP>({
    agent: "a",
    title: "faq",
    risk: "medium",
    payload: { kind: "faq", text: "your SSN is" },
    reach: 1,
    compliance: [],
  });
  const s1 = intake(q, [bad], beng);
  assert.equal(s1.requests[0]?.status, "pending", "policy can't auto-approve it");
  assert.equal(canApprove(s1.requests[0]!), false, "Approve locked at medium risk");
  assert.equal(approve(s1, s1.requests[0]!.id, "Ops", beng, "ok"), s1);
  const s2 = recheck({ ...s1, data: { banned: [] } }, beng);
  assert.equal(canApprove(s2.requests[0]!), true, "the lock follows the data");
});

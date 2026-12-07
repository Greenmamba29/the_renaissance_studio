/**
 * Human-in-the-loop (HIL) approval engine: domain-agnostic, pure TypeScript.
 * Copy into src/core/hil.ts of a new OSA project. No React, DOM or storage: it runs on web, Expo and Node.
 *
 * The contract every OSA product keeps:
 * - Agents never act directly. They emit requests; a human (or a policy for low/medium risk) decides.
 * - High risk is NEVER auto-approved, and needs a note. No policy switch turns that off.
 * - A failed Guardian check on a high-risk request locks Approve.
 * - v3: a domain can mark kinds human-gated (e.g. anything that moves money). A gated request is never
 *   auto-approved at ANY risk tier, whatever the policy or reach limit, and a failed Guardian check locks
 *   Approve on it too. The gate is stamped on the request at intake, so the UI and audit can show it.
 * - Only pending requests can be decided. Deny and "request changes" need a reason.
 * - Every request, check and decision is audited.
 * - Approving a request may emit follow-up requests (e.g. segment -> campaign -> activate), which go
 *   through the same intake.
 *
 * v3.4 (2026-10-05): high-stakes requests. A domain marks a request's stakes ("money", "legal" or "privacy": moving money,
 * agreeing to or publishing terms, agreements or privacy policies, handling personal data). Stakes always reach a
 * human at every tier and need a note. They also need an impact preview: the engine's impact() hook lists exactly
 * what will change (before → after). Without one, Guardian locks Approve. The approval records the impact the human
 * saw, and the server calls stillHolds(r, data, eng) before executing: if the data moved and the impact differs,
 * it refuses and the request goes back for a fresh approval. Asked for by the founder after cycle 11: "if there's
 * ever money involved, identify what those result changes will be before we execute".
 * v3.3 (2026-10-05): Guardian re-runs on every pending request whenever data changes inside intake (an
 * auto-approval spends budget, so a pending request's budget check must see it), and recheck(q, eng) does the same
 * for data changes that arrive from outside the HIL (engine polls, server facts). Before, pending requests kept
 * findings computed against stale data until a human approval happened to refresh them. Found in Plumb (open-seo).
 * v3.2 (2026-10-05): apply() receives the decided request (status and decision set), so a domain can record who
 * approved (a pricing sign-off, a consent recorded by). Before, apply() saw the undecided request and every
 * "approved by" in a domain record fell back to a placeholder. Found in Quire (presenton); Rosa's consent.record
 * had the same latent fallback ("Staff").
 * v3.1 (2026-10-03): every decision that approves (human or Policy) records the canonical JSON of the payload it
 * approved (decision.approved). A server that executes approved requests calls approvedFor(r, payload) and
 * refuses anything else, so an approval for one target (merge PR #42) can't be replayed on another (#43),
 * and a payload changed after approval doesn't run. Added for Agent Office (AgentSystemLabs/agent-office).
 * v3 (2026-10-01): human-only gate (humanOnly hook + request.gate), added for Tollgate (useautumn/autumn), where
 * every payment action must reach a human at every risk tier.
 * v2: generic over the app's own request type R (extra fields like orgId or rationale survive every
 * transition, fully typed) and its audit entry type A (e.g. tenant-stamped). Plug the domain in with an
 * Engine: apply(), review(), and the optional reach(), followUps(), revise(), actor() hooks.
 */
import { uid } from "./id.ts";

export type Risk = "low" | "medium" | "high";
export type Status = "pending" | "approved" | "denied" | "changes_requested" | "auto_approved";
export interface Finding { rule: string; ok: boolean; note: string }
export interface Decision {
  by: string;
  at: string;
  note?: string | undefined;
  /** v3.1: canonical JSON of the payload this decision approved. Set on approve and auto-approve only. */
  approved?: string | undefined;
  /** v3.4: canonical JSON of the impact preview the approver saw (high-stakes requests). */
  impact?: string | undefined;
}

/** v3.4: what makes a request high-stakes. Always a human's call, with a note and an impact preview. */
export type Stakes = "money" | "legal" | "privacy";

/** v3.4: exactly what a request will change, shown before approval and re-verified before execution. */
export interface Impact {
  summary: string;
  changes: { label: string; before: string; after: string }[];
}

export interface Request<P> {
  id: string;
  agent: string;
  title: string;
  risk: Risk;
  payload: P;
  reach: number; // how many people/records it touches
  status: Status;
  compliance: Finding[];
  createdAt: string;
  revision: number;
  decision?: Decision | undefined;
  /** v3: "human" when the engine's humanOnly() hook gated it. Set on intake and every re-check. */
  gate?: "human" | undefined;
  /** v3.4: set from the engine's stakes() hook on intake and every re-check. */
  stakes?: Stakes | undefined;
  /** v3.4: the engine's impact() preview, recomputed on intake and every re-check. */
  impact?: Impact | undefined;
}

export interface AuditEntry { id: string; at: string; actor: string; action: string; detail: string }

export interface Policy {
  autoApprove: Record<Exclude<Risk, "high">, boolean>;
  maxReachWithoutReview: number;
  agentsEnabled: Record<string, boolean>;
}

/** Any request shape the engine can drive. */
export type AnyRequest = Request<unknown>;
export type CreatedId = string | number;

export interface Queue<D, R extends AnyRequest = AnyRequest, A extends AuditEntry = AuditEntry> {
  data: D;
  requests: R[];
  audit: A[];
  policy: Policy;
}

export interface Engine<D, R extends AnyRequest = AnyRequest, A extends AuditEntry = AuditEntry> {
  /** Apply an approved request to the data. Pure. Receives the decided request: r.decision.by is the approver. */
  apply(r: R, data: D): { data: D; createdId?: CreatedId | undefined };
  /** Guardian checks. Pure; re-run on intake and whenever data changes. */
  review(payload: R["payload"], data: D): Finding[];
  /** Turn a base audit entry into the app's entry type (e.g. stamp the tenant). */
  entry(e: AuditEntry): A;
  /** How many records a payload touches. Re-run with review. Default: the request's own reach. */
  reach?(payload: R["payload"], data: D): number;
  /** Requests that should follow an approval (optional chaining). */
  followUps?(approved: R, data: D, createdId?: CreatedId): R[];
  /** Re-draft after "request changes". Default keeps the request as is. The engine resets id, status,
   *  createdAt, decision and bumps the revision, whatever this returns. */
  revise?(r: R, note: string, data: D): R;
  /** Display name for an agent id in the audit log. */
  actor?(agent: string): string;
  /** v3: requests that must always be decided by a human (e.g. payments). Never auto-approved; a failed
   *  Guardian check locks Approve as it does for high risk. Pure; re-run with review. */
  humanOnly?(r: R, data: D): boolean;
  /** v3.4: money, legal or privacy stakes. Implies human-only and a required note. Pure; re-run with review. */
  stakes?(r: R, data: D): Stakes | undefined;
  /** v3.4: exactly what applying the request would change. Required for high-stakes requests. Pure. */
  impact?(r: R, data: D): Impact | undefined;
}

const now = () => new Date().toISOString();

/** Stable JSON: object keys sorted, undefined members dropped, so equal payloads always compare equal. */
export function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map((v) => (v === undefined ? "null" : canonical(v))).join(",")}]`;
  const o = value as Record<string, unknown>;
  return `{${Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(",")}}`;
}

/** v3.1: true only if r was approved (by a human or Policy) for exactly this payload. Servers check this
 *  before executing; a request without a recorded payload (decided before v3.1) is refused. */
export function approvedFor(r: AnyRequest, payload: unknown): boolean {
  const ok = r.status === "approved" || r.status === "auto_approved";
  return ok && typeof r.decision?.approved === "string" && r.decision.approved === canonical(payload);
}

function logger<D, R extends AnyRequest, A extends AuditEntry>(eng: Engine<D, R, A>) {
  return (actor: string, action: string, detail: string): A => eng.entry({ id: uid("log"), at: now(), actor, action, detail });
}

/** v3.4: true if r is still safe to execute against `data`: approved for this payload and, for high-stakes requests,
 *  the impact the approver saw is still the impact now. A server calls this right before it acts. */
export function stillHolds<D, R extends AnyRequest, A extends AuditEntry>(r: R, data: D, eng: Engine<D, R, A>): boolean {
  if (!approvedFor(r, r.payload)) return false;
  if (!r.stakes) return true;
  const current = eng.impact?.(r, data);
  return !!current && r.decision?.impact === canonical(current);
}

/** High-risk and human-gated requests can't be approved while any Guardian check fails. */
export const canApprove = (r: AnyRequest) => !((r.risk === "high" || r.gate === "human") && r.compliance.some((f) => !f.ok));

/** True when no policy can approve this request: high risk, or gated to a human by the domain. */
export const humanGated = (r: AnyRequest) => r.risk === "high" || r.gate === "human";

/** What a human must supply to approve: high risk always needs a note. */
export const needsNote = (r: AnyRequest) => r.risk === "high" || !!r.stakes;

export function makeRequest<P>(r: Omit<Request<P>, "id" | "status" | "createdAt" | "revision"> & { revision?: number }): Request<P> {
  return { ...r, id: uid("req"), status: "pending", createdAt: now(), revision: r.revision ?? 1 };
}

function check<D, R extends AnyRequest, A extends AuditEntry>(r: R, data: D, eng: Engine<D, R, A>): R {
  const stakes = eng.stakes?.(r, data);
  const gate = eng.humanOnly?.(r, data) || stakes ? ("human" as const) : undefined;
  const impact = stakes ? eng.impact?.(r, data) : undefined;
  const compliance = eng.review(r.payload, data);
  if (stakes && !impact?.changes.length)
    compliance.push({ rule: "impact", ok: false, note: `A ${stakes} request needs a preview of exactly what it changes before anyone can approve it` });
  return { ...r, compliance, reach: eng.reach ? eng.reach(r.payload, data) : r.reach, gate, stakes, impact };
}

/** Route incoming requests: auto-approve where policy allows, otherwise queue for the human. */
export function intake<D, R extends AnyRequest, A extends AuditEntry, Q extends Queue<D, R, A>>(q: Q, incoming: R[], eng: Engine<D, R, A>): Q {
  const log = logger(eng);
  const name = (agent: string) => eng.actor?.(agent) ?? agent;
  const queue = incoming.filter((r) => q.policy.agentsEnabled[r.agent] !== false);
  if (!queue.length) return q; // nothing to route: keep identity (no re-render, no storage write)
  const s = { ...q, requests: [...q.requests], audit: [...q.audit] };
  for (let r = queue.shift(); r; r = queue.shift()) {
    const checked = check({ ...r, status: "pending" as const }, s.data, eng);
    const passes = checked.compliance.every((f) => f.ok);
    s.audit.unshift(log(name(checked.agent), "requested", checked.title));
    s.audit.unshift(log("Guardian", passes ? "cleared" : "flagged", `${checked.title}: ${checked.compliance.filter((f) => !f.ok).map((f) => f.rule).join(", ") || "all checks passed"}`));
    const auto = !humanGated(checked) && checked.risk !== "high" && s.policy.autoApprove[checked.risk] && passes && checked.reach <= s.policy.maxReachWithoutReview;
    if (!auto) { s.requests.unshift(checked); continue; }
    const done = { ...checked, status: "auto_approved" as const, decision: { by: "Policy", at: now(), note: `Auto-approved: ${checked.risk} risk`, approved: canonical(checked.payload) } };
    const { data, createdId } = eng.apply(done, s.data);
    s.data = data;
    s.requests.unshift(done);
    s.audit.unshift(log("Policy", "auto-approved", checked.title));
    s.requests = refresh(s.requests, s.data, eng);
    queue.push(...(eng.followUps?.(done, s.data, createdId) ?? []));
  }
  return s;
}

function refresh<D, R extends AnyRequest, A extends AuditEntry>(requests: R[], data: D, eng: Engine<D, R, A>): R[] {
  return requests.map((r) => (r.status === "pending" ? check(r, data, eng) : r));
}

/** v3.3: re-run Guardian (and the human gate and reach) on every pending request after data changed outside the
 *  HIL, e.g. an engine poll or a server fact landed. Decided requests are history and are never touched. */
export function recheck<D, R extends AnyRequest, A extends AuditEntry, Q extends Queue<D, R, A>>(q: Q, eng: Engine<D, R, A>): Q {
  if (!q.requests.some((r) => r.status === "pending")) return q;
  return { ...q, requests: refresh(q.requests, q.data, eng) };
}

const pendingById = <R extends AnyRequest>(requests: R[], id: string) => requests.find((x) => x.id === id && x.status === "pending");

export function approve<D, R extends AnyRequest, A extends AuditEntry, Q extends Queue<D, R, A>>(q: Q, id: string, by: string, eng: Engine<D, R, A>, note?: string): Q {
  const r = pendingById(q.requests, id);
  if (!r || !canApprove(r)) return q;
  if (needsNote(r) && !note?.trim()) return q;
  const decided = { ...r, status: "approved" as const, decision: { by, at: now(), note: note?.trim() || undefined, approved: canonical(r.payload), impact: r.impact ? canonical(r.impact) : undefined } };
  const { data, createdId } = eng.apply(decided, q.data);
  const requests = refresh(q.requests.map((x) => (x.id === id ? decided : x)), data, eng);
  const next = { ...q, data, requests, audit: [logger(eng)(by, "approved", `${r.title}${note?.trim() ? ` (${note.trim()})` : ""}`), ...q.audit] };
  return intake(next, eng.followUps?.(decided, data, createdId) ?? [], eng);
}

export function deny<D, R extends AnyRequest, A extends AuditEntry, Q extends Queue<D, R, A>>(q: Q, id: string, by: string, reason: string, eng: Engine<D, R, A>): Q {
  const r = pendingById(q.requests, id);
  if (!r || !reason.trim()) return q;
  const decided = { ...r, status: "denied" as const, decision: { by, at: now(), note: reason.trim() } };
  return { ...q, requests: q.requests.map((x) => (x.id === id ? decided : x)), audit: [logger(eng)(by, "denied", `${r.title}: ${reason.trim()}`), ...q.audit] };
}

export function requestChanges<D, R extends AnyRequest, A extends AuditEntry, Q extends Queue<D, R, A>>(q: Q, id: string, by: string, note: string, eng: Engine<D, R, A>): Q {
  const r = pendingById(q.requests, id);
  if (!r || !note.trim()) return q;
  const closedReq = { ...r, status: "changes_requested" as const, decision: { by, at: now(), note: note.trim() } };
  const closed = { ...q, requests: q.requests.map((x) => (x.id === id ? closedReq : x)), audit: [logger(eng)(by, "requested changes", `${r.title}: ${note.trim()}`), ...q.audit] };
  const draft = eng.revise?.(r, note.trim(), q.data) ?? r;
  const next = { ...draft, id: uid("req"), status: "pending" as const, createdAt: now(), revision: r.revision + 1, decision: undefined };
  return intake(closed, [next], eng);
}

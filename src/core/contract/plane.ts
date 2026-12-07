/**
 * The admin-plane contract (osa-plane/1): the only thing the Careerplacego Admin plane (Lovable Cloud) and a
 * governed app (the student app on Vercel) share. Pure TypeScript with NO imports, so the same bytes load in the
 * admin browser app, the Deno edge functions and the Node student app.
 *
 * Copies (byte-identical, a test fails on drift; `npm run sync:contract` rewrites them):
 *   src/core/contract/plane.ts              (source of truth, admin plane)
 *   supabase/functions/_shared/plane.ts      (edge functions)
 *   student/src/contract/plane.ts            (student app twin)
 *
 * Rules it encodes (lovable-admin-plane skill, "The contract between plane and apps"):
 * - Apps pull tenant policy; it is versioned, has a TTL, and apps fail closed when it is stale.
 * - Every app -> plane event and plane -> app command is HMAC-SHA256 signed over timestamp, method, path, body.
 *   Older than 5 minutes: rejected. Same id twice: rejected (replay).
 * - Ingest rejects any field the app's manifest doesn't declare (422), so user content can't ride along.
 * - The audit log is hash-chained: each entry stores the hash of the previous one.
 */

export const CONTRACT = "osa-plane/1";
export const MAX_SKEW_MS = 5 * 60_000;
export const GENESIS = "0".repeat(64);

export const HEADERS = {
  app: "x-osa-app",
  id: "x-osa-id",
  ts: "x-osa-timestamp",
  sig: "x-osa-signature",
} as const;

// ------------------------------------------------------------------ canonical JSON + crypto

/** Stable JSON: object keys sorted, undefined members dropped (same algorithm as the kit HIL engine). */
export function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value))
    return `[${value.map((v) => (v === undefined ? "null" : canonical(v))).join(",")}]`;
  const o = value as Record<string, unknown>;
  return `{${Object.keys(o)
    .sort()
    .filter((k) => o[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
    .join(",")}}`;
}

const hex = (b: ArrayBuffer) =>
  [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

export async function hmacHex(key: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey(
    "raw",
    enc.encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(message)));
}

export async function sha256Hex(message: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(message)));
}

/** Constant-time compare (no early exit). */
export function safeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

// ------------------------------------------------------------------ signing

export interface Signable {
  /** Unique per MESSAGE; the replay key. Not the idempotency key: a retried command is a new message carrying the
   *  same command id, or the retry is refused as a replay (found in the Careerplacego split, 2026-10-10). */
  id: string;
  /** Milliseconds since epoch, as sent in x-osa-timestamp. */
  ts: number;
  method: string;
  /** Path only, no origin or query (e.g. "/ingest"). */
  path: string;
  body: string;
}

export const signingString = (m: Signable) =>
  `${CONTRACT}\n${m.id}\n${m.ts}\n${m.method.toUpperCase()}\n${m.path}\n${m.body}`;

export const sign = (key: string, m: Signable) => hmacHex(key, signingString(m));

/** Headers for a signed request. */
export async function signedHeaders(
  app: string,
  key: string,
  m: Signable,
): Promise<Record<string, string>> {
  return {
    [HEADERS.app]: app,
    [HEADERS.id]: m.id,
    [HEADERS.ts]: String(m.ts),
    [HEADERS.sig]: await sign(key, m),
    "content-type": "application/json",
  };
}

/** Where a receiver remembers message ids until they can no longer be replayed. */
export interface ReplayCache {
  /** Returns false when the id was already seen (a replay). Atomic in real stores (unique insert). `now` is the
   *  verifier's clock, so expiry follows the same clock as the freshness check. */
  claim(id: string, until: number, now: number): Promise<boolean>;
}

export function memoryReplayCache(): ReplayCache & { size(): number } {
  const seen = new Map<string, number>();
  return {
    size: () => seen.size,
    async claim(id, until, now) {
      for (const [k, t] of seen) if (t < now) seen.delete(k);
      if (seen.has(id)) return false;
      seen.set(id, until);
      return true;
    },
  };
}

export type Verdict = { ok: true } | { ok: false; status: 400 | 401 | 409; reason: string };

/** Verify a signed message: shape, freshness (5 min), signature, then replay. Order matters: a forged or stale
 *  message must never consume a replay slot. */
export async function verifySigned(
  key: string,
  m: { [K in keyof Signable]?: Signable[K] | undefined } & { sig?: string | null | undefined },
  now: number,
  cache: ReplayCache,
): Promise<Verdict> {
  if (
    !m.id ||
    !m.sig ||
    !m.method ||
    !m.path ||
    typeof m.body !== "string" ||
    !Number.isFinite(m.ts)
  )
    return { ok: false, status: 400, reason: "missing signature headers" };
  if (!key) return { ok: false, status: 401, reason: "unknown app" };
  const ts = Number(m.ts);
  if (Math.abs(now - ts) > MAX_SKEW_MS)
    return { ok: false, status: 401, reason: "stale: timestamp outside the 5-minute window" };
  const want = await sign(key, { id: m.id, ts, method: m.method, path: m.path, body: m.body });
  if (!safeEqual(want, m.sig)) return { ok: false, status: 401, reason: "bad signature" };
  if (!(await cache.claim(`${m.id}`, ts + MAX_SKEW_MS, now)))
    return { ok: false, status: 409, reason: "replay: message id already used" };
  return { ok: true };
}

// ------------------------------------------------------------------ manifest

export type DataRightsOp = "export" | "delete" | "correct";
export type EventKind = "usage" | "heartbeat" | "audit" | "data_rights.receipt" | "wioa.aggregate";
export type CommandKind =
  | "data_rights.export"
  | "data_rights.delete"
  | "data_rights.correct"
  | "policy.refresh"
  | "engine.allow";

export interface AppManifest {
  contract: typeof CONTRACT;
  id: string;
  name: string;
  owner: string;
  host: string;
  upstream: { repo: string; pin: string; license: string };
  /** Data the APP holds. The plane only lists these; it never stores them. */
  dataCategories: { id: string; description: string; userContent: boolean }[];
  /** Policy keys the app enforces. */
  policies: (keyof PolicyBody)[];
  /** Every event kind the app emits and the exact data fields it may carry. Anything else is a 422. */
  events: { kind: EventKind; fields: string[] }[];
  dataRights: DataRightsOp[];
  commands: CommandKind[];
}

/** Field names that mean end-user content. A manifest may not declare them, and ingest refuses them. */
export const CONTENT_FIELDS: readonly string[] = [
  "resume",
  "cv",
  "cv_text",
  "profile",
  "transcript",
  "cover_letter",
  "letter",
  "report",
  "body",
  "text",
  "content",
  "message",
  "tracker",
  "email",
  "name",
  "phone",
  "audio",
  "file",
];

const ID_RE = /^[a-z][a-z0-9-]{1,40}$/;
const FIELD_RE = /^[a-z][a-z0-9_]{0,40}$/;
const SITE_ID_RE = /^[a-z][a-z0-9-]{1,40}$/;
const EVENT_KINDS: readonly EventKind[] = [
  "usage",
  "heartbeat",
  "audit",
  "data_rights.receipt",
  "wioa.aggregate",
];
const POLICY_KEYS: readonly (keyof PolicyBody)[] = [
  "model",
  "selfHostedOnly",
  "retentionDays",
  "region",
  "egressAllowlist",
  "flags",
  "tenantType",
  "workforce",
];

export function validateManifest(x: unknown): string[] {
  const m = x as Partial<AppManifest> | null;
  const e: string[] = [];
  if (!m || typeof m !== "object") return ["manifest is not an object"];
  if (m.contract !== CONTRACT) e.push(`contract must be "${CONTRACT}"`);
  if (!m.id || !ID_RE.test(m.id)) e.push("id: lowercase letters, digits and dashes");
  if (!m.name) e.push("name is required");
  if (!m.upstream?.license) e.push("upstream.license is required");
  if (!Array.isArray(m.dataCategories) || !m.dataCategories.length)
    e.push("dataCategories is required");
  if (!Array.isArray(m.events)) e.push("events is required");
  for (const ev of m.events ?? []) {
    if (!EVENT_KINDS.includes(ev.kind)) e.push(`events: unknown kind ${String(ev.kind)}`);
    for (const f of ev.fields ?? []) {
      if (!FIELD_RE.test(f)) e.push(`events.${ev.kind}: bad field name ${f}`);
      if (CONTENT_FIELDS.includes(f))
        e.push(`events.${ev.kind}: "${f}" is end-user content; the plane never takes it`);
    }
  }
  for (const p of m.policies ?? [])
    if (!POLICY_KEYS.includes(p)) e.push(`policies: unknown key ${String(p)}`);
  return e;
}

// ------------------------------------------------------------------ events (app -> plane)

export type Scalar = string | number | boolean;
export interface PlaneEvent {
  id: string;
  kind: EventKind;
  app: string;
  tenant: string;
  at: string;
  data: Record<string, Scalar>;
}

const EVENT_KEYS = ["app", "at", "data", "id", "kind", "tenant"];

/** 422 when anything in the event isn't declared by the manifest, or looks like content. */
export function checkEvent(
  ev: unknown,
  m: AppManifest,
): { ok: true; event: PlaneEvent } | { ok: false; status: 422; reason: string; fields: string[] } {
  const bad = (reason: string, fields: string[] = []) => ({
    ok: false as const,
    status: 422 as const,
    reason,
    fields,
  });
  const o = ev as Record<string, unknown> | null;
  if (!o || typeof o !== "object" || Array.isArray(o)) return bad("event is not an object");
  const extra = Object.keys(o).filter((k) => !EVENT_KEYS.includes(k));
  if (extra.length) return bad("undeclared top-level fields", extra);
  if (o["app"] !== m.id) return bad("event app does not match the signing app");
  if (typeof o["tenant"] !== "string" || !o["tenant"]) return bad("tenant is required");
  if (typeof o["id"] !== "string" || typeof o["at"] !== "string")
    return bad("id and at are required");
  const spec = m.events.find((x) => x.kind === o["kind"]);
  if (!spec) return bad(`event kind ${String(o["kind"])} is not declared in the manifest`);
  const data = o["data"] as Record<string, unknown> | null;
  if (!data || typeof data !== "object" || Array.isArray(data))
    return bad("data must be an object");
  const undeclared = Object.keys(data).filter(
    (k) => !spec.fields.includes(k) || CONTENT_FIELDS.includes(k),
  );
  if (undeclared.length) return bad("undeclared fields", undeclared);
  const nonScalar = Object.entries(data)
    .filter(
      ([, v]) =>
        !["string", "number", "boolean"].includes(typeof v) ||
        (typeof v === "string" && v.length > 200),
    )
    .map(([k]) => k);
  if (nonScalar.length) return bad("fields must be short scalars (no documents)", nonScalar);
  return { ok: true, event: o as unknown as PlaneEvent };
}

// ------------------------------------------------------------------ policy (plane -> app, pulled)

export type ModelChoice =
  | { kind: "anthropic"; label: string }
  | { kind: "openai_compatible"; label: string; baseUrl: string }
  | { kind: "self_hosted"; label: string; baseUrl: string };

/** A tenant is a college (institution) or a workforce development board running WIOA programs. */
export type TenantType = "institution" | "workforce_board";

/** WIOA primary and additional indicators (TEGL 10-16 change 2; the board's contract sets the numbers). */
export interface WioaTargets {
  /** Employment rate 2nd quarter after exit, percent. */
  employmentQ2: number;
  /** Employment rate 4th quarter after exit, percent. */
  employmentQ4: number;
  /** Median earnings 2nd quarter after exit, dollars. */
  medianEarningsQ2: number;
  /** Credential attainment rate, percent. */
  credential: number;
  /** Measurable skill gains rate, percent. */
  msg: number;
  /** Employment rate at exit, percent (additional indicator). */
  employmentAtExit: number;
  /** Share of unsubsidized exits at or above the self-sufficiency wage, percent. */
  selfSufficiency: number;
}

/**
 * Workforce-board configuration the app enforces: where participants enroll (sites), which funding stream their
 * residency maps to (WDAs), the wage line, how long program records are kept after close-out, and the targets
 * per program. Configuration only: no participant, employer or case note is ever here.
 */
export interface WorkforcePolicy {
  sites: { id: string; name: string }[];
  /** Funding streams by residency: a workforce development area per county or city. */
  fundingStreams: { id: string; label: string; wda: string }[];
  /** Hourly, dollars. Placements at or above it count toward the self-sufficiency indicator. */
  selfSufficiencyWage: number;
  /** Program records are kept this long after close-out (the RFP says seven years after final expenditures). */
  retentionYearsAfterCloseout: number;
  targets: { adult: WioaTargets; dislocated_worker: WioaTargets };
}

export interface PolicyBody {
  model: ModelChoice;
  /** "No student data to third-party models": only a self-hosted model is valid. */
  selfHostedOnly: boolean;
  retentionDays: number;
  region: string;
  /** Hosts the app's runtimes may reach besides the model. "*.example.com" matches subdomains. */
  egressAllowlist: string[];
  flags: Record<string, boolean>;
  /** Absent means "institution". */
  tenantType?: TenantType | undefined;
  /** Required when tenantType is "workforce_board"; the app refuses enrollment without it. */
  workforce?: WorkforcePolicy | undefined;
}

export interface PolicyDoc extends PolicyBody {
  app: string;
  tenant: string;
  version: number;
  issuedAt: string;
  /** Apps must refetch within this many seconds, and refuse to act once it has passed. */
  ttlSeconds: number;
}

export const sendsToThirdParty = (m: ModelChoice) => m.kind !== "self_hosted";

export function modelHosts(m: ModelChoice): string[] {
  if (m.kind === "anthropic") return ["api.anthropic.com"];
  try {
    return [new URL(m.baseUrl).hostname];
  } catch {
    return [];
  }
}

/** Problems that make a policy unenforceable. The plane's Guardian and the app both run this. */
export function policyProblems(p: PolicyBody & { ttlSeconds?: number }): string[] {
  const e: string[] = [];
  if (p.selfHostedOnly && p.model.kind !== "self_hosted")
    e.push("self-hosted only is on, but the model is a third party");
  if (!Number.isInteger(p.retentionDays) || p.retentionDays < 30 || p.retentionDays > 3650)
    e.push("retention must be 30 to 3650 days");
  if (p.ttlSeconds !== undefined && (p.ttlSeconds < 60 || p.ttlSeconds > 86_400))
    e.push("policy TTL must be 1 minute to 24 hours");
  for (const h of p.egressAllowlist)
    if (!/^(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h))
      e.push(`egress host ${h} is not a public hostname`);
  if (p.tenantType === "workforce_board") {
    const w = p.workforce;
    if (!w) e.push("a workforce board needs the workforce block (sites, funding streams, targets)");
    else {
      if (!w.sites.length || w.sites.some((s) => !SITE_ID_RE.test(s.id) || !s.name))
        e.push("workforce.sites: at least one site with an id (lowercase, dashes) and a name");
      if (
        !w.fundingStreams.length ||
        w.fundingStreams.some((f) => !SITE_ID_RE.test(f.id) || !f.wda)
      )
        e.push("workforce.fundingStreams: at least one stream with an id and a WDA");
      if (!(w.selfSufficiencyWage > 0 && w.selfSufficiencyWage < 500))
        e.push("workforce.selfSufficiencyWage must be an hourly dollar amount");
      if (
        !Number.isInteger(w.retentionYearsAfterCloseout) ||
        w.retentionYearsAfterCloseout < 3 ||
        w.retentionYearsAfterCloseout > 30
      )
        e.push("workforce.retentionYearsAfterCloseout must be 3 to 30 years");
      for (const prog of ["adult", "dislocated_worker"] as const) {
        const t = w.targets?.[prog];
        if (!t) {
          e.push(`workforce.targets.${prog} is required`);
          continue;
        }
        for (const k of [
          "employmentQ2",
          "employmentQ4",
          "credential",
          "msg",
          "employmentAtExit",
          "selfSufficiency",
        ] as const)
          if (!(t[k] >= 0 && t[k] <= 100))
            e.push(`workforce.targets.${prog}.${k} must be a percent`);
        if (!(t.medianEarningsQ2 > 0))
          e.push(`workforce.targets.${prog}.medianEarningsQ2 must be dollars`);
      }
    }
  } else if (p.workforce) e.push("workforce block set on a tenant that is not a workforce board");
  return e;
}

export const egressFor = (p: PolicyBody) => [
  ...new Set([...p.egressAllowlist, ...modelHosts(p.model)]),
];

export function hostAllowed(host: string, allow: readonly string[]): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  return allow.some((a) =>
    a.startsWith("*.") ? h.endsWith(a.slice(1)) && h.length > a.length - 1 : h === a,
  );
}

export type PolicyState = "fresh" | "stale" | "missing";

/** Fail closed: a cached policy past its TTL is "stale", and apps refuse governed actions on it. */
export function policyState(
  cached: { doc: PolicyDoc; fetchedAt: number } | undefined,
  now: number,
): PolicyState {
  if (!cached) return "missing";
  return now - cached.fetchedAt <= cached.doc.ttlSeconds * 1000 ? "fresh" : "stale";
}

// ------------------------------------------------------------------ commands (plane -> app, pushed)

export interface PlaneCommand {
  /** Idempotency key. An app that sees it twice returns the first receipt and does nothing. */
  id: string;
  kind: CommandKind;
  app: string;
  tenant: string;
  /** The approval that authorised it (HIL request id in the plane). */
  requestId: string;
  /** Opaque subject the app resolves (its own account id). Never an email or a name. */
  subject?: string | undefined;
  /** engine.allow: the blocked engine path prefix a human approved, and until when. */
  allow?: { path: string; until: string } | undefined;
  issuedAt: string;
}

export interface Receipt {
  commandId: string;
  requestId: string;
  outcome: "done" | "failed" | "not_found";
  at: string;
  /** Counts only (files exported, snapshots deleted): never the data itself. */
  counts: Record<string, number>;
}

/** An opaque subject id: what the plane may hold about a person. No @, no spaces. */
export const isOpaqueSubject = (s: string) => /^[A-Za-z0-9_-]{6,64}$/.test(s);

// ------------------------------------------------------------------ hash-chained audit

export interface ChainFields {
  at: string;
  tenant: string;
  actor: string;
  action: string;
  detail: string;
}

/** Length-prefixed UTF-8 fields, so no separator inside a field can forge a boundary. SQL can compute the same
 *  string with octet_length(). */
export function chainMessage(prev: string, f: ChainFields): string {
  const enc = new TextEncoder();
  return [prev, f.at, f.tenant, f.actor, f.action, f.detail]
    .map((s) => `${enc.encode(s).length}:${s}`)
    .join("");
}

/** Synchronous SHA-256 (FIPS 180-4), hex. The audit chain is sealed inside pure reducers, which can't await
 *  crypto.subtle. A test checks it against crypto.subtle; the database computes the same hash with pgcrypto. */
export function sha256HexSync(message: string): string {
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const bytes = new TextEncoder().encode(message);
  const len = bytes.length;
  const padded = new Uint8Array(((len + 9 + 63) >> 6) << 6);
  padded.set(bytes);
  padded[len] = 0x80;
  const bits = len * 8;
  const dv = new DataView(padded.buffer);
  dv.setUint32(padded.length - 4, bits >>> 0);
  dv.setUint32(padded.length - 8, Math.floor(bits / 0x100000000));
  const w = new Array<number>(64).fill(0);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15] ?? 0;
      const b = w[i - 2] ?? 0;
      const s0 = rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3);
      const s1 = rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10);
      w[i] = ((w[i - 16] ?? 0) + s0 + (w[i - 7] ?? 0) + s1) | 0;
    }
    let [a, b, c, d, e, f, g, h] = H as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + (K[i] ?? 0) + (w[i] ?? 0)) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    const add = [a, b, c, d, e, f, g, h];
    for (let i = 0; i < 8; i++) H[i] = ((H[i] ?? 0) + (add[i] ?? 0)) | 0;
  }
  return H.map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
}

export const chainHash = (prev: string, f: ChainFields) => sha256HexSync(chainMessage(prev, f));

/** Entries oldest first. Returns the index of the first broken link, or -1 when intact. */
export function verifyChain(entries: (ChainFields & { prev: string; hash: string })[]): number {
  let prev = GENESIS;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (!e || e.prev !== prev || e.hash !== chainHash(prev, e)) return i;
    prev = e.hash;
  }
  return -1;
}

/**
 * Jev (TypeSafe System One) for Guardian rules: pure TypeScript, no dependencies, no React/DOM/storage.
 * Copy into src/core/jev.ts of an OSA project, next to hil.ts. Runs on web, Expo, Node and Cloudflare Workers.
 *
 * Added 2026-10-28 (Conductor). Guardian rules that read language (does a call opening disclose the AI, does a
 * checkbox mean marketing consent) were regexes. Jev answers typed questions with calibrated probabilities;
 * the decision stays in code, in each product's Guardian, where it is visible and testable.
 *
 * The contract every OSA product keeps:
 * - Jev makes judgments, code decides. Ask atomic questions ("does the opening say it's an AI?"), never the
 *   decision ("is this call compliant?"). Map the answers to a finding with a truth table, including the band
 *   between the thresholds.
 * - A failed call is an error, never an answer. askJev() never throws and never turns a failure into a "no":
 *   it returns { ok: false, error } and the Guardian keeps Approve locked until Jev reads cleanly.
 * - Guardian review() stays pure and synchronous. Jev runs before it (server side, where the key lives), its
 *   results land in the product's data keyed by judgmentKey(), and hil.recheck() re-runs Guardian on them.
 * - The API key stays on the server. The exact request is kept with every result, so any finding can be rerun.
 * - The model is pinned (JEV_MODEL) so a model release can't silently move a threshold. Bump it deliberately
 *   and re-run the product's probe cases.
 *
 * API: POST https://api.typesafe.ai/v1/systemone (docs.typesafe.ai/api/system-one). Text only.
 */
import { canonical } from "./hil.ts";

export const JEV_MODEL = "jev-1.14.0";
export const JEV_ENDPOINT = "https://api.typesafe.ai/v1/systemone";

export type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

export interface NoulQuestion { type: "noul"; instructions: string; criteria?: { true: string | null; false: string | null } }
export interface ChoiceQuestion { type: "choice"; instructions: string; criteria: Record<string, string | null> }
export interface ScoreQuestion { type: "score"; instructions: string; criteria: string[] }
export type JevQuestion = NoulQuestion | ChoiceQuestion | ScoreQuestion;

export interface JevRequest { model: string; state: Json; questions: Record<string, JevQuestion> }

export interface NoulAnswer { type: "noul"; noul: number }
export interface ChoiceAnswer { type: "choice"; choice: string; confidence: number; probabilities: Record<string, number> }
export interface ScoreAnswer { type: "score"; score: number; confidence: number; probabilities: Record<string, number> }
export type JevAnswer = NoulAnswer | ChoiceAnswer | ScoreAnswer;

export type JevResult =
  | { ok: true; model: string; answers: Record<string, JevAnswer>; inputTokens?: number | undefined; request: JevRequest }
  | { ok: false; error: string; status?: number | undefined; request: JevRequest };

/** A Noul question. Describe `whenFalse` as a concrete situation, not as "not <whenTrue>". */
export function noul(instructions: string, whenTrue: string, whenFalse: string): NoulQuestion {
  return { type: "noul", instructions, criteria: { true: whenTrue, false: whenFalse } };
}

/** Starting thresholds from TypeSafe's guidance: above 0.7 reads yes, below 0.3 reads no, between is unsettled. */
export interface Thresholds { yes: number; no: number }
export const DEFAULT_THRESHOLDS: Thresholds = { yes: 0.7, no: 0.3 };
export type Band = "yes" | "no" | "unsettled";

/** Read a Noul probability as yes / no / unsettled. The unsettled band gets its own row in every truth table. */
export function band(p: number, t: Thresholds = DEFAULT_THRESHOLDS): Band {
  if (!Number.isFinite(p)) return "unsettled";
  return p >= t.yes ? "yes" : p <= t.no ? "no" : "unsettled";
}

/** FNV-1a over the canonical JSON of what was judged: same content, same key; one changed word, new key. */
export function judgmentKey(topic: string, content: unknown): string {
  const s = canonical(content);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return `${topic}:${(h >>> 0).toString(16).padStart(8, "0")}`;
}

/** Plain text a person would read from an HTML body: tags dropped, entities for the common characters decoded. */
export function readableText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
}

export interface AskOptions {
  apiKey: string;
  fetch?: typeof fetch;
  endpoint?: string;
  timeoutMs?: number;
  /** Retries on 429 and 5xx. Default 2. */
  retries?: number;
  /** Test hook for backoff waits. */
  sleep?: (ms: number) => Promise<void>;
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function isAnswer(a: unknown, q: JevQuestion): a is JevAnswer {
  if (!a || typeof a !== "object") return false;
  const x = a as Record<string, unknown>;
  if (q.type === "noul") return typeof x["noul"] === "number" && (x["noul"] as number) >= 0 && (x["noul"] as number) <= 1;
  if (q.type === "choice") return typeof x["choice"] === "string" && !!x["probabilities"] && typeof x["probabilities"] === "object";
  return typeof x["score"] === "number" && !!x["probabilities"] && typeof x["probabilities"] === "object";
}

/** Ask Jev. Never throws: every failure (no key, network, HTTP, malformed answer) comes back as { ok: false }. */
export async function askJev(req: JevRequest, opts: AskOptions): Promise<JevResult> {
  const fail = (error: string, status?: number): JevResult => ({ ok: false, error, status, request: req });
  if (!opts.apiKey) return fail("no TypeSafe API key on the server");
  if (!Object.keys(req.questions).length) return fail("no questions");
  const endpoint = opts.endpoint ?? JEV_ENDPOINT;
  if (!endpoint.startsWith("https://")) return fail("Jev endpoint must be https");
  const doFetch = opts.fetch ?? fetch;
  const sleep = opts.sleep ?? wait;
  const retries = opts.retries ?? 2;
  let last = fail("not attempted");
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt) await sleep(500 * 2 ** (attempt - 1));
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? 15000);
    try {
      const res = await doFetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${opts.apiKey}` },
        body: JSON.stringify(req),
        signal: ctl.signal,
      });
      if (res.status === 429 || res.status >= 500) { last = fail(`TypeSafe returned ${res.status}`, res.status); continue; }
      const body: unknown = await res.json().catch(() => undefined);
      if (!res.ok) {
        const detail = body && typeof body === "object" ? (body as Record<string, unknown>)["detail"] : undefined;
        return fail(`TypeSafe returned ${res.status}${detail ? `: ${typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 200)}` : ""}`, res.status);
      }
      const b = (body ?? {}) as Record<string, unknown>;
      const answers = (b["answers"] ?? {}) as Record<string, unknown>;
      for (const [name, q] of Object.entries(req.questions)) if (!isAnswer(answers[name], q)) return fail(`TypeSafe answer for "${name}" is missing or malformed`, res.status);
      const usage = b["usage"] as Record<string, unknown> | undefined;
      return { ok: true, model: typeof b["model"] === "string" ? b["model"] : req.model, answers: answers as Record<string, JevAnswer>, inputTokens: typeof usage?.["input_tokens"] === "number" ? usage["input_tokens"] : undefined, request: req };
    } catch (e) {
      last = fail(ctl.signal.aborted ? "TypeSafe request timed out" : `TypeSafe unreachable: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      clearTimeout(timer);
    }
  }
  return last;
}

/** What a product stores per judged item: Noul probabilities, or the error. Plain JSON, safe to persist. */
export interface Judgment {
  key: string;
  at: string;
  status: "answered" | "error";
  model?: string | undefined;
  nouls: Record<string, number>;
  error?: string | undefined;
  /** Canonical JSON of the exact request, so the finding can be rerun. */
  request: string;
}

export function toJudgment(key: string, r: JevResult, at = new Date().toISOString()): Judgment {
  if (!r.ok) return { key, at, status: "error", nouls: {}, error: r.error, request: canonical(r.request) };
  const nouls: Record<string, number> = {};
  for (const [k, a] of Object.entries(r.answers)) if (a.type === "noul") nouls[k] = a.noul;
  return { key, at, status: "answered", model: r.model, nouls, request: canonical(r.request) };
}

/** Plain-JSON shape check for judgments read back from storage or a server response (untrusted). */
export function isJudgment(x: unknown): x is Judgment {
  if (!x || typeof x !== "object") return false;
  const j = x as Record<string, unknown>;
  return typeof j["key"] === "string" && typeof j["at"] === "string" && (j["status"] === "answered" || j["status"] === "error")
    && !!j["nouls"] && typeof j["nouls"] === "object" && Object.values(j["nouls"] as object).every((v) => typeof v === "number")
    && typeof j["request"] === "string";
}

// App state: one HIL queue per workspace (multi-tenant), plus the signed-in profile. Pure reducer.
import { approve, deny, intake, recheck, requestChanges, type Policy } from "./hil.ts";
import { uid } from "./id.ts";
import {
  answerOffer,
  draftQuote,
  makeCard,
  parseAsk,
  postCardRequest,
  searchSuppliers,
  sendQuoteRequest,
} from "./agent.ts";
import { checkIngestUrl, keyHint, platformOf, restreamRequest } from "./broadcast.ts";
import { makeEngine } from "./engine.ts";
import { DEFAULT_PROFILE, ORGS, seedData } from "./mock.ts";
import type {
  ConnectionId,
  ConnectionStatus,
  Lot,
  OrgQueue,
  PlatformId,
  Profile,
  Show,
  SourceKind,
} from "./types.ts";

export const STORAGE_KEY = "renaissance.state.v2";
export const VERSION = 2; // v2: Go Live (broadcast + restream destinations)

export interface State {
  version: number;
  orgId: string;
  profile: Profile;
  orgs: Record<string, OrgQueue>;
  lastHeard?: { showId: string; ok: boolean; text: string } | undefined;
  theme: "light" | "dark";
}

const POLICY: Policy = {
  autoApprove: { low: true, medium: false },
  maxReachWithoutReview: 50,
  agentsEnabled: { sourcing: true, deal: true },
};

export function fresh(now = Date.now()): State {
  const orgs: Record<string, OrgQueue> = {};
  for (const o of ORGS)
    orgs[o.id] = {
      data: seedData(o.id, now),
      requests: [],
      audit: [],
      policy: {
        ...POLICY,
        autoApprove: { ...POLICY.autoApprove },
        agentsEnabled: { ...POLICY.agentsEnabled },
      },
    };
  const first = ORGS[0]?.id ?? "org_harbor";
  const s: State = {
    version: VERSION,
    orgId: first,
    profile: { ...DEFAULT_PROFILE },
    orgs,
    theme: "light",
  };
  // The live show already holds an open offer: let the deal desk propose its answer.
  for (const o of ORGS) {
    const q = s.orgs[o.id];
    if (!q) continue;
    const reqs = q.data.offers
      .map((x) => answerOffer(x, q.data))
      .filter((r): r is NonNullable<typeof r> => !!r);
    s.orgs[o.id] = intake(q, reqs, makeEngine(o.id));
  }
  return s;
}

export function isState(v: unknown): v is State {
  if (!v || typeof v !== "object") return false;
  const s = v as Partial<State>;
  return (
    s.version === VERSION &&
    typeof s.orgId === "string" &&
    !!s.orgs &&
    typeof s.orgs === "object" &&
    !!s.profile &&
    (s.theme === "light" || s.theme === "dark") &&
    Object.values(s.orgs).every(
      (q) =>
        !!q &&
        Array.isArray(q.requests) &&
        Array.isArray(q.data?.shows) &&
        Array.isArray(q.data?.destinations),
    )
  );
}

export type Action =
  | { type: "onboard"; profile: Profile }
  | { type: "switchOrg"; orgId: string }
  | { type: "chat"; showId: string; text: string }
  | { type: "offer"; showId: string; lotId: string; qty: number; unitPrice: number }
  | { type: "listen"; showId: string; text: string }
  | { type: "approve"; id: string; note?: string | undefined }
  | { type: "deny"; id: string; reason: string }
  | { type: "changes"; id: string; note: string }
  | { type: "buyerQuote"; quoteId: string; decision: "accepted" | "declined" }
  | { type: "requestSample"; quoteId: string }
  | { type: "setConnection"; id: ConnectionId; status: ConnectionStatus }
  | { type: "setLot"; showId: string; lotId: string }
  | { type: "disclose"; showId: string }
  | { type: "scheduleShow"; show: Omit<Show, "id" | "viewers" | "status"> }
  | { type: "goLive"; showId: string }
  | { type: "addLot"; lot: Omit<Lot, "id"> }
  | { type: "setAutoLow"; on: boolean }
  | { type: "setTheme"; theme: "light" | "dark" }
  | { type: "addDestination"; platform: PlatformId; url: string; key: string; label?: string }
  | { type: "removeDestination"; id: string }
  | {
      type: "connectSource";
      showId: string;
      source: SourceKind;
      ingestUrl: string;
      ingestKey: string;
      demo: boolean;
    }
  | { type: "feedArrived"; showId: string; live: boolean }
  | { type: "proposeRestream"; showId: string; destinationIds: string[] }
  | { type: "stopRestream"; showId: string; destinationId?: string | undefined }
  | { type: "reset" };

function withOrg(s: State, fn: (q: OrgQueue) => OrgQueue): State {
  const q = s.orgs[s.orgId];
  if (!q) return s;
  const next = fn(q);
  return next === q ? s : { ...s, orgs: { ...s.orgs, [s.orgId]: next } };
}

const me = (s: State) => s.profile.company || s.profile.name || "You";
const now = () => new Date().toISOString();

export function reducer(s: State, a: Action): State {
  const eng = makeEngine(s.orgId);
  switch (a.type) {
    case "onboard":
      return { ...s, profile: { ...a.profile, onboarded: true } };
    case "switchOrg":
      return s.orgs[a.orgId] ? { ...s, orgId: a.orgId } : s;
    case "reset":
      return { ...fresh(), profile: s.profile, theme: s.theme };
    case "setTheme":
      return { ...s, theme: a.theme };
    case "chat": {
      const text = a.text.trim();
      if (!text) return s;
      return withOrg(s, (q) => ({
        ...q,
        data: {
          ...q.data,
          chat: [
            ...q.data.chat,
            { id: uid("m"), showId: a.showId, author: me(s), text, kind: "chat", at: now() },
          ],
        },
      }));
    }
    case "offer": {
      if (!(a.qty > 0) || !(a.unitPrice > 0)) return s;
      return withOrg(s, (q) => {
        const offer = {
          id: uid("off"),
          showId: a.showId,
          lotId: a.lotId,
          buyer: me(s),
          qty: Math.round(a.qty),
          unitPrice: a.unitPrice,
          status: "open" as const,
          at: now(),
        };
        const data = {
          ...q.data,
          offers: [...q.data.offers, offer],
          chat: [
            ...q.data.chat,
            {
              id: uid("m"),
              showId: a.showId,
              author: me(s),
              text: `Offer: ${offer.qty.toLocaleString("en-US")} at $${a.unitPrice}`,
              kind: "offer" as const,
              at: now(),
            },
          ],
        };
        const req = answerOffer(offer, data);
        return intake({ ...q, data }, req ? [req] : [], eng);
      });
    }
    case "listen": {
      const ask = parseAsk(a.text);
      if (!ask) return { ...s, lastHeard: { showId: a.showId, ok: false, text: a.text } };
      const next = withOrg(s, (q) => {
        const show = q.data.shows.find((x) => x.id === a.showId);
        const card = makeCard(a.showId, ask, searchSuppliers(ask), now());
        if (!show || !card) return q;
        const quote = draftQuote(
          card,
          show.host,
          "Buyer in this show",
          q.data.quotes.length + 1,
          now(),
        );
        const data = {
          ...q.data,
          cards: [...q.data.cards, card],
          quotes: [...q.data.quotes, quote],
          chat: [
            ...q.data.chat,
            {
              id: uid("m"),
              showId: a.showId,
              author: "Heard",
              text: a.text.trim(),
              kind: "chat" as const,
              at: now(),
            },
          ],
        };
        return intake({ ...q, data }, [postCardRequest(card), sendQuoteRequest(quote)], eng);
      });
      return { ...next, lastHeard: { showId: a.showId, ok: next !== s, text: a.text } };
    }
    case "approve":
      return withOrg(s, (q) => approve(q, a.id, me(s), eng, a.note));
    case "deny":
      return withOrg(s, (q) => deny(q, a.id, me(s), a.reason, eng));
    case "changes":
      return withOrg(s, (q) => requestChanges(q, a.id, me(s), a.note, eng));
    case "buyerQuote":
      return withOrg(s, (q) => ({
        ...q,
        data: {
          ...q.data,
          quotes: q.data.quotes.map((x) =>
            x.id === a.quoteId && x.status === "sent" ? { ...x, status: a.decision } : x,
          ),
        },
      }));
    case "requestSample":
      return withOrg(s, (q) => ({
        ...q,
        data: {
          ...q.data,
          quotes: q.data.quotes.map((x) =>
            x.id === a.quoteId && x.sample === "none" && x.status !== "declined"
              ? { ...x, sample: "requested" as const }
              : x,
          ),
        },
      }));
    case "setConnection":
      return withOrg(s, (q) => ({
        ...q,
        data: {
          ...q.data,
          connections: q.data.connections.map((c) =>
            c.id === a.id ? { ...c, status: a.status } : c,
          ),
        },
      }));
    case "setLot":
      return withOrg(s, (q) => ({
        ...q,
        data: {
          ...q.data,
          shows: q.data.shows.map((x) =>
            x.id === a.showId && x.lotIds.includes(a.lotId) ? { ...x, currentLotId: a.lotId } : x,
          ),
        },
      }));
    case "disclose":
      return withOrg(s, (q) => {
        const data = {
          ...q.data,
          shows: q.data.shows.map((x) => (x.id === a.showId ? { ...x, aiDisclosed: true } : x)),
          chat: [
            ...q.data.chat,
            {
              id: uid("m"),
              showId: a.showId,
              author: "System",
              text: "An AI sourcing assistant is listening in this show. It never sends a quote without the seller's approval.",
              kind: "system" as const,
              at: now(),
            },
          ],
        };
        return recheck({ ...q, data }, eng);
      });
    case "scheduleShow": {
      if (!a.show.title.trim() || !a.show.lotIds.length) return s;
      return withOrg(s, (q) => ({
        ...q,
        data: {
          ...q.data,
          shows: [...q.data.shows, { ...a.show, id: uid("show"), viewers: 0, status: "scheduled" }],
        },
      }));
    }
    case "goLive":
      return withOrg(s, (q) => ({
        ...q,
        data: {
          ...q.data,
          shows: q.data.shows.map((x) =>
            x.id === a.showId && x.status === "scheduled"
              ? {
                  ...x,
                  status: "live",
                  startsAt: now(),
                  viewers: 1,
                  currentLotId: x.currentLotId ?? x.lotIds[0],
                }
              : x,
          ),
        },
      }));
    case "addLot": {
      const l = a.lot;
      if (
        !l.title.trim() ||
        !(l.unitPrice > 0) ||
        !(l.floorPrice > 0) ||
        l.floorPrice > l.unitPrice ||
        !(l.units > 0) ||
        !(l.moq > 0)
      )
        return s;
      return withOrg(s, (q) => ({
        ...q,
        data: { ...q.data, lots: [...q.data.lots, { ...l, id: uid("lot") }] },
      }));
    }
    case "addDestination": {
      const url = a.url.trim();
      if (checkIngestUrl(url) || !a.key.trim()) return s;
      const p = platformOf(a.platform);
      return withOrg(s, (q) => ({
        ...q,
        data: {
          ...q.data,
          destinations: [
            ...q.data.destinations,
            {
              id: uid("dest"),
              platform: a.platform,
              label: a.label?.trim() || p.label,
              url,
              keyHint: keyHint(a.key),
            },
          ],
        },
      }));
    }
    case "removeDestination":
      return withOrg(s, (q) => {
        const live = q.data.shows.some((x) => x.broadcast?.restreamIds.includes(a.id));
        if (live) return q; // stop the restream first
        return {
          ...q,
          data: { ...q.data, destinations: q.data.destinations.filter((x) => x.id !== a.id) },
        };
      });
    case "connectSource":
      return withOrg(s, (q) => ({
        ...q,
        data: {
          ...q.data,
          shows: q.data.shows.map((x) =>
            x.id === a.showId
              ? {
                  ...x,
                  broadcast: {
                    source: a.source,
                    ingestUrl: a.ingestUrl,
                    ingestKeyHint: a.source === "camera" ? "" : keyHint(a.ingestKey),
                    sourceLive: false,
                    restreamIds: x.broadcast?.restreamIds ?? [],
                    demo: a.demo,
                  },
                }
              : x,
          ),
        },
      }));
    case "feedArrived":
      return withOrg(s, (q) => {
        const data = {
          ...q.data,
          shows: q.data.shows.map((x) =>
            x.id === a.showId && x.broadcast
              ? {
                  ...x,
                  broadcast: {
                    ...x.broadcast,
                    sourceLive: a.live,
                    restreamIds: a.live ? x.broadcast.restreamIds : [],
                  },
                }
              : x,
          ),
        };
        return recheck({ ...q, data }, eng);
      });
    case "proposeRestream": {
      const q = s.orgs[s.orgId];
      const show = q?.data.shows.find((x) => x.id === a.showId);
      const ids = [...new Set(a.destinationIds)];
      if (!q || !show || !ids.length) return s;
      const already = q.requests.some(
        (r) =>
          r.status === "pending" &&
          r.payload.kind === "stream.restream" &&
          r.payload.showId === a.showId,
      );
      if (already) return s;
      return withOrg(s, (qq) => intake(qq, [restreamRequest(show, ids, qq.data)], eng));
    }
    case "stopRestream":
      return withOrg(s, (q) => {
        const show = q.data.shows.find((x) => x.id === a.showId);
        if (!show?.broadcast?.restreamIds.length) return q;
        const left = a.destinationId
          ? show.broadcast.restreamIds.filter((id) => id !== a.destinationId)
          : [];
        const data = {
          ...q.data,
          shows: q.data.shows.map((x) =>
            x.id === show.id && x.broadcast
              ? { ...x, broadcast: { ...x.broadcast, restreamIds: left } }
              : x,
          ),
          chat: [
            ...q.data.chat,
            {
              id: uid("m"),
              showId: show.id,
              author: "System",
              text: left.length
                ? "Restream to one platform stopped."
                : "Restreaming stopped. The show continues on the floor.",
              kind: "system" as const,
              at: now(),
            },
          ],
        };
        return recheck({ ...q, data }, eng);
      });
    case "setAutoLow":
      return withOrg(s, (q) => ({
        ...q,
        policy: { ...q.policy, autoApprove: { ...q.policy.autoApprove, low: a.on } },
      }));
  }
}

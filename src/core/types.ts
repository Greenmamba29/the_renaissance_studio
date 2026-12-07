// Domain types for The Renaissance: the live wholesale floor. Pure TypeScript, no React/DOM.
import type { AuditEntry, Queue, Request } from "./hil.ts";

export type Role = "wholesaler" | "creator_wholesaler" | "small_business" | "large_company";
export type VolumeBand = "under_10k" | "10k_50k" | "50k_250k" | "250k_1m" | "over_1m";

export interface Profile {
  name: string;
  company: string;
  role: Role;
  categories: string[];
  volumeBand?: VolumeBand | undefined;
  onboarded: boolean;
}

export interface Lot {
  id: string;
  title: string;
  category: string;
  unitPrice: number; // seller's list price per unit, USD
  floorPrice: number; // lowest price the seller will accept per unit
  units: number; // units available
  moq: number; // minimum order quantity
  unitLabel: string;
}

export type ShowStatus = "live" | "scheduled" | "ended";
export interface Show {
  id: string;
  title: string;
  host: string;
  category: string;
  status: ShowStatus;
  startsAt: string; // ISO
  viewers: number;
  lotIds: string[];
  currentLotId?: string | undefined;
  aiDisclosed: boolean; // the room was told an AI assistant is listening
  broadcast?: Broadcast | undefined;
}

// Go Live: where the show comes in from, and which outside platforms it is restreamed to.
export type SourceKind = "zoom" | "obs" | "camera";
export type PlatformId =
  "youtube" | "twitch" | "facebook" | "kick" | "tiktok" | "linkedin" | "x" | "custom";
export interface Destination {
  id: string;
  platform: PlatformId;
  label: string;
  url: string; // RTMP(S) ingest URL, without the key
  keyHint: string; // "••••ab12": the full key is held server-side, never in saved browser state
}
export interface Broadcast {
  source: SourceKind;
  ingestUrl: string; // where the host points Zoom / OBS
  ingestKeyHint: string;
  sourceLive: boolean; // the feed is arriving
  restreamIds: string[]; // destinations currently receiving the show
  demo: boolean; // true until LiveKit Cloud keys are set
}

export type ChatKind = "chat" | "offer" | "system" | "agent";
export interface ChatMsg {
  id: string;
  showId: string;
  author: string;
  text: string;
  kind: ChatKind;
  at: string;
}

export type OfferStatus = "open" | "countered" | "accepted" | "declined";
export interface Offer {
  id: string;
  showId: string;
  lotId: string;
  buyer: string;
  qty: number;
  unitPrice: number;
  status: OfferStatus;
  counterPrice?: number | undefined;
  at: string;
}

export interface SupplierOption {
  id: string;
  supplier: string;
  location: string;
  unitPrice: number;
  moq: number;
  leadDays: number;
  sampleDays: number;
  rating: number; // 0-5
}

export interface SourcingAsk {
  item: string;
  qty: number;
  targetPrice?: number | undefined;
}

export interface SourcingCard {
  id: string;
  showId: string;
  ask: SourcingAsk;
  options: SupplierOption[];
  priceToBeat: number; // best landed unit price found
  posted: boolean; // shown to the room
  at: string;
}

export interface PriceTier {
  minQty: number;
  unitPrice: number;
}
export type SampleStatus = "none" | "requested" | "shipped" | "received";
export type QuoteStatus = "draft" | "awaiting_approval" | "sent" | "accepted" | "declined";
export interface Quote {
  id: string;
  number: string;
  showId?: string | undefined;
  buyer: string;
  seller: string;
  item: string;
  qty: number;
  tiers: PriceTier[];
  moq: number;
  terms: string; // e.g. "Net 30"
  validDays: number;
  sample: SampleStatus;
  status: QuoteStatus;
  createdAt: string;
  sourcedFrom?: string | undefined; // supplier behind the quote, if the agent sourced it
}

export type ConnectionId = "zoom" | "accio" | "livekit" | "medusa" | "stripe";
export type ConnectionStatus = "connected" | "demo" | "not_connected";
export interface Connection {
  id: ConnectionId;
  status: ConnectionStatus;
  detail: string;
}

export interface Data {
  shows: Show[];
  lots: Lot[];
  chat: ChatMsg[];
  offers: Offer[];
  cards: SourcingCard[];
  quotes: Quote[];
  connections: Connection[];
  destinations: Destination[];
}

// Everything the agents may propose. Consequential kinds are human-gated in the engine.
export type Payload =
  | { kind: "card.post"; cardId: string }
  | { kind: "quote.send"; quoteId: string }
  | { kind: "offer.accept"; offerId: string }
  | { kind: "offer.counter"; offerId: string; unitPrice: number }
  | { kind: "stream.restream"; showId: string; destinationIds: string[] };

export type Req = Request<Payload>;
export interface Audit extends AuditEntry {
  org: string;
}
export type OrgQueue = Queue<Data, Req, Audit>;

export interface Org {
  id: string;
  name: string;
  kind: "seller" | "buyer";
}

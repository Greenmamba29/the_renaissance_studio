// Go Live: bring a show in (Zoom, OBS, camera) and restream it out to other platforms.
// Pure TypeScript. The real transport is LiveKit Ingress (in) and Egress (out); see src/lib/livekit.server.ts.
// Restreaming publishes the show to the public, so it is always a human decision (high risk, human-gated).
import { makeRequest } from "./hil.ts";
import { isPrivateHost } from "./net-guard.ts";
import type { Data, Destination, PlatformId, Req, Show, SourceKind } from "./types.ts";

export interface Platform {
  id: PlatformId;
  label: string;
  /** Default ingest URL when the platform publishes one; empty means "paste it from the platform". */
  url: string;
  /** Where the host finds the stream key. */
  keyHelp: string;
}

// Ingest URLs change; the host can always paste the one their platform shows them.
export const PLATFORMS: Platform[] = [
  {
    id: "youtube",
    label: "YouTube",
    url: "rtmp://a.rtmp.youtube.com/live2",
    keyHelp: "YouTube Studio → Go live → Stream → Stream key",
  },
  {
    id: "twitch",
    label: "Twitch",
    url: "rtmp://live.twitch.tv/app",
    keyHelp: "Twitch Creator Dashboard → Settings → Stream → Primary stream key",
  },
  {
    id: "facebook",
    label: "Facebook",
    url: "rtmps://live-api-s.facebook.com:443/rtmp/",
    keyHelp: "Facebook Live Producer → Streaming software → Stream key",
  },
  {
    id: "kick",
    label: "Kick",
    url: "",
    keyHelp: "Kick dashboard → Settings → Stream URL & Key",
  },
  {
    id: "tiktok",
    label: "TikTok",
    url: "",
    keyHelp:
      "TikTok LIVE Producer (accounts with stream-key access only) → Server URL and Stream key",
  },
  {
    id: "linkedin",
    label: "LinkedIn",
    url: "",
    keyHelp: "LinkedIn Live event → Stream settings → Stream URL and Stream key",
  },
  {
    id: "x",
    label: "X",
    url: "",
    keyHelp: "X Media Studio → Producer → Sources → RTMP URL and Stream key",
  },
  {
    id: "custom",
    label: "Other (RTMP)",
    url: "",
    keyHelp: "Any service that gives you an RTMP URL and key",
  },
];

export const platformOf = (id: PlatformId): Platform =>
  PLATFORMS.find((p) => p.id === id) ?? (PLATFORMS[PLATFORMS.length - 1] as Platform);

export interface SourceInfo {
  id: SourceKind;
  label: string;
  how: string[];
}

export const SOURCES: SourceInfo[] = [
  {
    id: "zoom",
    label: "Zoom meeting",
    how: [
      "Zoom web settings → Meeting → Allow livestreaming → turn on Custom live streaming service.",
      "In the meeting: More → Live on Custom Live Streaming Service.",
      "Paste the Stream URL and Stream key below, then Go Live.",
    ],
  },
  {
    id: "obs",
    label: "OBS or an encoder",
    how: [
      "OBS → Settings → Stream → Service: Custom.",
      "Paste the Server URL and Stream key below.",
      "Start Streaming.",
    ],
  },
  {
    id: "camera",
    label: "This device's camera",
    how: [
      "Allow camera and microphone when the browser asks.",
      "You go live straight from this tab.",
    ],
  },
];

export const sourceOf = (id: SourceKind): SourceInfo =>
  SOURCES.find((s) => s.id === id) ?? (SOURCES[0] as SourceInfo);

/** Only RTMP(S) to a public host. Returns an error sentence, or null when the URL is usable. */
export function checkIngestUrl(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    return "That isn't a valid URL. It should start with rtmp:// or rtmps://";
  }
  if (u.protocol !== "rtmp:" && u.protocol !== "rtmps:")
    return "Stream URLs start with rtmp:// or rtmps://";
  if (isPrivateHost(u.hostname)) return "That address points at a private network";
  return null;
}

/** Last 4 characters only: the full stream key never sits in the browser's saved state. */
export function keyHint(key: string): string {
  const k = key.trim();
  return k.length <= 4 ? "••••" : `••••${k.slice(-4)}`;
}

export function names(ids: string[], d: Data): string {
  const labels = ids
    .map((id) => d.destinations.find((x) => x.id === id))
    .filter((x): x is Destination => !!x)
    .map((x) => x.label);
  if (labels.length <= 1) return labels[0] ?? "no platforms";
  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

export function restreamRequest(show: Show, destinationIds: string[], d: Data): Req {
  return makeRequest({
    agent: "producer",
    title: `Restream "${show.title}" to ${names(destinationIds, d)}`,
    risk: "high",
    payload: { kind: "stream.restream", showId: show.id, destinationIds },
    reach: destinationIds.length,
    compliance: [],
  });
}

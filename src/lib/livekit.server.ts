/**
 * LiveKit Cloud on the server: Ingress (bring Zoom / OBS in) and Egress (restream out over RTMP).
 * No SDK dependency: LiveKit's server API is Twirp over HTTPS with a short-lived HS256 access token.
 * Secrets come only from the server environment (LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET);
 * the browser never sees them, and full stream keys never go back into saved browser state.
 *
 * Docs: https://docs.livekit.io/reference/other/ingress/api.md and
 *       https://docs.livekit.io/reference/other/egress/api.md
 */
import { createHmac } from "node:crypto";
import { checkIngestUrl } from "../core/broadcast.ts";

export interface LiveKitEnv {
  url?: string | undefined; // e.g. wss://my-project.livekit.cloud
  apiKey?: string | undefined;
  apiSecret?: string | undefined;
}

export interface LiveKitCreds {
  url: string;
  apiKey: string;
  apiSecret: string;
}

export type Fetch = (input: string, init: RequestInit) => Promise<Response>;

export const configured = (env: LiveKitEnv): boolean => !!(env.url && env.apiKey && env.apiSecret);

const b64url = (s: string | Buffer) =>
  Buffer.from(s).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

/** A LiveKit access token with only the grant one call needs, valid for `ttl` seconds. */
export function accessToken(
  env: LiveKitCreds,
  video: Record<string, boolean | string>,
  ttl = 120,
  now = Math.floor(Date.now() / 1000),
): string {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(
    JSON.stringify({
      iss: env.apiKey,
      sub: "renaissance-server",
      nbf: now - 5,
      exp: now + ttl,
      video,
    }),
  );
  const sig = b64url(createHmac("sha256", env.apiSecret).update(`${header}.${body}`).digest());
  return `${header}.${body}.${sig}`;
}

const httpBase = (url: string) =>
  url.replace(/^wss:/, "https:").replace(/^ws:/, "http:").replace(/\/$/, "");

async function twirp<T>(
  env: LiveKitCreds,
  service: string,
  method: string,
  grant: Record<string, boolean | string>,
  body: unknown,
  fetcher: Fetch,
): Promise<T> {
  const res = await fetcher(`${httpBase(env.url)}/twirp/livekit.${service}/${method}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken(env, grant)}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok)
    throw new Error(`LiveKit ${service}.${method} failed (${res.status}): ${text.slice(0, 200)}`);
  return (text ? JSON.parse(text) : {}) as T;
}

function need(env: LiveKitEnv): LiveKitCreds {
  const { url, apiKey, apiSecret } = env;
  if (!url || !apiKey || !apiSecret) throw new Error("LiveKit is not configured on the server");
  return { url, apiKey, apiSecret };
}

/** An RTMP address that Zoom ("Custom live streaming service") or OBS pushes the show into. */
export async function createRtmpIngress(
  env: LiveKitEnv,
  room: string,
  host: string,
  fetcher: Fetch = fetch,
): Promise<{ ingressId: string; url: string; streamKey: string }> {
  const e = need(env);
  const info = await twirp<Record<string, string>>(
    e,
    "Ingress",
    "CreateIngress",
    { ingressAdmin: true },
    {
      input_type: "RTMP_INPUT",
      name: `${room}-in`,
      room_name: room,
      participant_identity: `${room}-host-feed`,
      participant_name: host,
      enable_transcoding: true,
    },
    fetcher,
  );
  return {
    ingressId: info["ingressId"] ?? info["ingress_id"] ?? "",
    url: info["url"] ?? "",
    streamKey: info["streamKey"] ?? info["stream_key"] ?? "",
  };
}

/** Restream the room to one or more RTMP endpoints ("rtmp://host/app/<key>"). Transcodes once for all. */
export async function startRestream(
  env: LiveKitEnv,
  room: string,
  rtmpUrls: string[],
  fetcher: Fetch = fetch,
): Promise<{ egressId: string }> {
  const e = need(env);
  if (!rtmpUrls.length) throw new Error("Pick at least one platform");
  for (const u of rtmpUrls) {
    const err = checkIngestUrl(u);
    if (err) throw new Error(err);
  }
  const info = await twirp<Record<string, string>>(
    e,
    "Egress",
    "StartRoomCompositeEgress",
    { roomRecord: true },
    { room_name: room, layout: "speaker", stream_outputs: [{ protocol: "RTMP", urls: rtmpUrls }] },
    fetcher,
  );
  return { egressId: info["egressId"] ?? info["egress_id"] ?? "" };
}

export async function stopEgress(env: LiveKitEnv, egressId: string, fetcher: Fetch = fetch) {
  return twirp(
    need(env),
    "Egress",
    "StopEgress",
    { roomRecord: true },
    { egress_id: egressId },
    fetcher,
  );
}

/** rtmp://a.rtmp.youtube.com/live2 + key → rtmp://a.rtmp.youtube.com/live2/key */
export const withKey = (url: string, key: string) =>
  `${url.replace(/\/+$/, "")}/${encodeURIComponent(key.trim())}`;

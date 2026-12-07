import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "node:crypto";
import {
  configured,
  createRtmpIngress,
  startRestream,
  stopEgress,
  withKey,
  type LiveKitEnv,
} from "@/lib/livekit.server";

/**
 * /api/live/* — LiveKit Ingress/Egress on the server.
 *   GET  /api/live/status            → { configured } (safe to call from the browser)
 *   POST /api/live/ingress           { room, host }                       → { url, streamKey }
 *   POST /api/live/restream          { room, outputs: [{ url, key }] }    → { egressId }
 *   POST /api/live/stop              { egressId }
 * Writes cost money on LiveKit, so until sign-in lands they need the operator token
 * (LIVE_OPERATOR_TOKEN, a server secret). The app runs Go Live in demo mode meanwhile.
 */
const env = (): LiveKitEnv => ({
  url: process.env["LIVEKIT_URL"],
  apiKey: process.env["LIVEKIT_API_KEY"],
  apiSecret: process.env["LIVEKIT_API_SECRET"],
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

function operator(request: Request): boolean {
  const want = process.env["LIVE_OPERATOR_TOKEN"] ?? "";
  const got = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (want.length < 24 || got.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

const str = (v: unknown, max = 200) =>
  typeof v === "string" && v.trim() && v.length <= max ? v.trim() : null;

async function handle({ request, params }: { request: Request; params: { _splat?: string } }) {
  const path = params._splat ?? "";
  const e = env();
  if (request.method === "GET" && path === "status") return json({ configured: configured(e) });
  if (request.method !== "POST") return json({ error: "Not found" }, 404);
  if (!configured(e)) return json({ error: "LiveKit is not configured yet", demo: true }, 503);
  if (!operator(request)) return json({ error: "Sign-in required" }, 401);

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: "Send JSON" }, 400);
  }
  try {
    if (path === "ingress") {
      const room = str(body["room"], 64);
      const host = str(body["host"], 80) ?? "Host";
      if (!room || !/^[a-z0-9_-]+$/i.test(room)) return json({ error: "Bad room name" }, 400);
      const r = await createRtmpIngress(e, room, host);
      return json({ url: r.url, streamKey: r.streamKey, ingressId: r.ingressId });
    }
    if (path === "restream") {
      const room = str(body["room"], 64);
      const outputs = Array.isArray(body["outputs"]) ? body["outputs"] : [];
      if (!room || !outputs.length || outputs.length > 8)
        return json({ error: "Bad request" }, 400);
      const urls = outputs.map((o) => {
        const u = str((o as Record<string, unknown>)["url"], 300);
        const k = str((o as Record<string, unknown>)["key"], 300);
        if (!u || !k) throw new Error("Every platform needs a URL and a stream key");
        return withKey(u, k);
      });
      return json(await startRestream(e, room, urls));
    }
    if (path === "stop") {
      const id = str(body["egressId"], 100);
      if (!id) return json({ error: "Bad request" }, 400);
      await stopEgress(e, id);
      return json({ ok: true });
    }
    return json({ error: "Not found" }, 404);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "LiveKit call failed" }, 502);
  }
}

export const Route = createFileRoute("/api/live/$")({
  server: { handlers: { GET: handle, POST: handle } },
});

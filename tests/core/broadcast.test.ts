// node --test tests/core/*.test.ts — Go Live: sources in, restream out, always a human's call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { checkIngestUrl, keyHint } from "../../src/core/broadcast.ts";
import { fresh, isState, reducer, type State } from "../../src/core/state.ts";
import {
  accessToken,
  createRtmpIngress,
  startRestream,
  withKey,
  type Fetch,
} from "../../src/lib/livekit.server.ts";

const org = (s: State) => s.orgs[s.orgId]!;
const show = (s: State) => org(s).data.shows.find((x) => x.id === "show_live")!;
const restreams = (s: State) => org(s).requests.filter((r) => r.payload.kind === "stream.restream");

function ready(): State {
  let s = fresh();
  s = reducer(s, {
    type: "connectSource",
    showId: "show_live",
    source: "zoom",
    ingestUrl: "rtmps://demo.livekit.invalid/x",
    ingestKey: "ren_abcdef123456",
    demo: true,
  });
  return s;
}

test("ingest URLs: RTMP(S) to public hosts only", () => {
  assert.equal(checkIngestUrl("rtmp://a.rtmp.youtube.com/live2"), null);
  assert.equal(checkIngestUrl("rtmps://live-api-s.facebook.com:443/rtmp/"), null);
  assert.ok(checkIngestUrl("https://youtube.com"));
  assert.ok(checkIngestUrl("rtmp://127.0.0.1/live"));
  assert.ok(checkIngestUrl("rtmp://localhost/live"));
  assert.ok(checkIngestUrl("not a url"));
});

test("stream keys: only a 4-character hint is ever saved", () => {
  assert.equal(keyHint("live_abcd-1234-wxyz"), "••••wxyz");
  let s = fresh();
  s = reducer(s, {
    type: "addDestination",
    platform: "twitch",
    url: "rtmp://live.twitch.tv/app",
    key: "live_secret_9876",
  });
  const saved = JSON.stringify(s);
  assert.ok(!saved.includes("live_secret_9876"), "full key never stored");
  assert.ok(org(s).data.destinations.some((d) => d.label === "Twitch" && d.keyHint === "••••9876"));
  const before = org(s).data.destinations.length;
  s = reducer(s, {
    type: "addDestination",
    platform: "custom",
    url: "rtmp://10.0.0.5/x",
    key: "k",
  });
  assert.equal(org(s).data.destinations.length, before, "private host refused");
  assert.ok(isState(s));
});

test("connecting a source keeps only the ingest key hint", () => {
  const s = ready();
  assert.equal(show(s).broadcast?.source, "zoom");
  assert.equal(show(s).broadcast?.ingestKeyHint, "••••3456");
  assert.ok(!JSON.stringify(s).includes("ren_abcdef123456"));
});

test("restream is human-gated, Guardian waits for the feed, approval needs a note", () => {
  let s = ready();
  s = reducer(s, {
    type: "proposeRestream",
    showId: "show_live",
    destinationIds: ["dest_youtube"],
  });
  const r = restreams(s)[0]!;
  assert.equal(r.status, "pending", "never auto-approved");
  assert.equal(r.risk, "high");
  assert.equal(r.gate, "human");
  assert.ok(
    r.compliance.some((c) => c.rule === "feed" && !c.ok),
    "no feed yet: Approve locked",
  );
  const blocked = reducer(s, { type: "approve", id: r.id, note: "go" });
  assert.equal(restreams(blocked)[0]!.status, "pending");

  s = reducer(s, { type: "feedArrived", showId: "show_live", live: true });
  assert.ok(
    restreams(s)[0]!.compliance.every((c) => c.ok),
    "recheck after the feed arrives",
  );
  const noNote = reducer(s, { type: "approve", id: r.id });
  assert.equal(restreams(noNote)[0]!.status, "pending", "high risk needs a note");
  s = reducer(s, { type: "approve", id: r.id, note: "Launch day: go wide" });
  assert.equal(restreams(s)[0]!.status, "approved");
  assert.deepEqual(show(s).broadcast?.restreamIds, ["dest_youtube"]);
  assert.ok(org(s).data.chat.some((m) => /also streaming on YouTube/.test(m.text)));

  // Can't delete a platform that's live; stopping clears it.
  const kept = reducer(s, { type: "removeDestination", id: "dest_youtube" });
  assert.ok(org(kept).data.destinations.some((d) => d.id === "dest_youtube"));
  s = reducer(s, { type: "stopRestream", showId: "show_live" });
  assert.deepEqual(show(s).broadcast?.restreamIds, []);
});

test("one pending restream per show; a dropped feed ends restreams", () => {
  let s = ready();
  s = reducer(s, { type: "feedArrived", showId: "show_live", live: true });
  s = reducer(s, {
    type: "proposeRestream",
    showId: "show_live",
    destinationIds: ["dest_youtube"],
  });
  s = reducer(s, {
    type: "proposeRestream",
    showId: "show_live",
    destinationIds: ["dest_youtube"],
  });
  assert.equal(restreams(s).length, 1);
  s = reducer(s, { type: "approve", id: restreams(s)[0]!.id, note: "ok" });
  s = reducer(s, { type: "feedArrived", showId: "show_live", live: false });
  assert.deepEqual(show(s).broadcast?.restreamIds, []);
});

test("LiveKit server calls: signed token, Twirp paths, keys appended", async () => {
  const env = { url: "wss://demo.livekit.cloud", apiKey: "APIkey", apiSecret: "s3cret" };
  const t = accessToken(env, { ingressAdmin: true }, 60, 1_000_000);
  const [h, b, sig] = t.split(".");
  const want = createHmac("sha256", "s3cret").update(`${h}.${b}`).digest("base64url");
  assert.equal(sig, want);
  const claims = JSON.parse(Buffer.from(b!, "base64url").toString());
  assert.equal(claims.iss, "APIkey");
  assert.equal(claims.exp, 1_000_060);
  assert.deepEqual(claims.video, { ingressAdmin: true });

  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const fake: Fetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(String(init.body)) });
    return new Response(
      url.includes("Ingress")
        ? JSON.stringify({ ingressId: "IN_1", url: "rtmps://x.livekit.cloud/x", streamKey: "sk" })
        : JSON.stringify({ egressId: "EG_1" }),
      { status: 200 },
    );
  };
  const ing = await createRtmpIngress(env, "show_live", "Harbor Lane", fake);
  assert.deepEqual(ing, { ingressId: "IN_1", url: "rtmps://x.livekit.cloud/x", streamKey: "sk" });
  assert.equal(calls[0]!.url, "https://demo.livekit.cloud/twirp/livekit.Ingress/CreateIngress");
  assert.equal(calls[0]!.body["room_name"], "show_live");

  const out = withKey("rtmp://a.rtmp.youtube.com/live2/", "abc-123");
  assert.equal(out, "rtmp://a.rtmp.youtube.com/live2/abc-123");
  const eg = await startRestream(env, "show_live", [out], fake);
  assert.equal(eg.egressId, "EG_1");
  assert.equal(
    calls[1]!.url,
    "https://demo.livekit.cloud/twirp/livekit.Egress/StartRoomCompositeEgress",
  );
  await assert.rejects(startRestream(env, "show_live", ["rtmp://127.0.0.1/x/k"], fake), /private/);
  await assert.rejects(
    createRtmpIngress({ url: "", apiKey: "", apiSecret: "" }, "r", "h", fake),
    /not configured/,
  );
});

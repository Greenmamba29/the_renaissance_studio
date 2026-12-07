import { useEffect, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Check, Copy, Radio, Square, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PLATFORMS, SOURCES, checkIngestUrl, names, platformOf, sourceOf } from "@/core/broadcast";
import type { PlatformId, SourceKind } from "@/core/types";
import { useApp } from "@/store/context";
import { RequestCard } from "@/components/app/RequestCard";
import { Empty, Pill } from "@/components/app/kit";
import { cn } from "@/lib/utils";

const DEMO_INGEST = "rtmps://demo.livekit.invalid/x";

function demoKey() {
  const a = new Uint8Array(9);
  crypto.getRandomValues(a);
  return `ren_${Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

function CopyField({
  id,
  label,
  value,
  secret,
}: {
  id: string;
  label: string;
  value: string;
  secret?: boolean;
}) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    } catch {
      setDone(false);
    }
  };
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <div className="mt-1.5 flex gap-2">
        <Input
          id={id}
          readOnly
          value={value}
          type={secret ? "password" : "text"}
          className="h-11 font-mono text-base md:text-sm"
          onFocus={(e) => e.currentTarget.select()}
        />
        <Button type="button" variant="outline" className="h-11 shrink-0" onClick={copy}>
          {done ? (
            <Check className="size-4" aria-hidden />
          ) : (
            <Copy className="size-4" aria-hidden />
          )}
          {done ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}

export default function GoLive({ showId }: { showId: string }) {
  const { data, dispatch, requests } = useApp();
  const show = data.shows.find((s) => s.id === showId);
  const livekit = data.connections.find((c) => c.id === "livekit");
  const [server, setServer] = useState<"checking" | "ready" | "demo">("checking");
  const [freshKey, setFreshKey] = useState<string>("");
  const [picked, setPicked] = useState<string[]>([]);
  const [platform, setPlatform] = useState<PlatformId>("twitch");
  const [url, setUrl] = useState(platformOf("twitch").url);
  const [key, setKey] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    let on = true;
    fetch("/api/live/status")
      .then((r) => (r.ok ? r.json() : { configured: false }))
      .then((j: { configured?: boolean }) => on && setServer(j.configured ? "ready" : "demo"))
      .catch(() => on && setServer("demo"));
    return () => {
      on = false;
    };
  }, []);

  if (!show)
    return (
      <Empty title="That show isn't here">
        <Link to="/studio" className="underline" data-allow-small>
          Back to Studio
        </Link>
      </Empty>
    );

  const b = show.broadcast;
  const live = show.status === "live";
  const demo = server !== "ready" || livekit?.status !== "connected";
  const pending = requests.filter(
    (r) =>
      r.status === "pending" && r.payload.kind === "stream.restream" && r.payload.showId === showId,
  );
  const restreaming = b?.restreamIds ?? [];
  const idle = data.destinations.filter((d) => !restreaming.includes(d.id));

  const connect = (source: SourceKind) => {
    const k = source === "camera" ? "" : demoKey();
    setFreshKey(k);
    dispatch({
      type: "connectSource",
      showId,
      source,
      ingestUrl: source === "camera" ? "" : DEMO_INGEST,
      ingestKey: k,
      demo,
    });
  };

  const addDest = (e: FormEvent) => {
    e.preventDefault();
    const bad = checkIngestUrl(url);
    if (bad) return setErr(bad);
    if (!key.trim()) return setErr("Paste the stream key from the platform.");
    dispatch({ type: "addDestination", platform, url, key });
    setKey("");
    setErr("");
    setMsg(
      `${platformOf(platform).label} added. Only the last 4 characters of the key are kept here.`,
    );
  };

  const propose = () => {
    if (!picked.length) return setMsg("Tick at least one platform.");
    dispatch({ type: "proposeRestream", showId, destinationIds: picked });
    setPicked([]);
    setMsg("Sent for approval below: restreaming publishes your show, so it needs your sign-off.");
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Button asChild variant="ghost" className="h-11 px-2">
          <Link to="/live/$showId" params={{ showId }}>
            <ArrowLeft className="size-4" />
            Show
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-2xl font-extrabold leading-tight md:text-3xl">
            Go Live
          </h1>
          <p className="text-sm text-muted-foreground">{show.title}</p>
        </div>
        {live ? <Pill t="bad">Live on the floor</Pill> : <Pill>Scheduled</Pill>}
        {restreaming.length ? <Pill t="good">Also on {names(restreaming, data)}</Pill> : null}
      </div>

      {demo ? (
        <div className="mb-5 rounded-xl border-2 border-gold bg-card p-3 text-sm" role="note">
          <strong>Demo mode.</strong>{" "}
          {server === "checking"
            ? "Checking the live server…"
            : "Nothing is sent to Zoom or any platform until LiveKit Cloud keys are added on the server and LiveKit is connected. Every step below works so you can rehearse."}
        </div>
      ) : null}

      {!live ? (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4">
          <p className="min-w-0 flex-1 text-sm">
            The show has to be live on the floor before you bring a feed in.
          </p>
          <Button className="h-11" onClick={() => dispatch({ type: "goLive", showId })}>
            Start the show
          </Button>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-4 rounded-2xl border bg-card p-5" aria-labelledby="in">
          <h2 id="in" className="font-display text-2xl font-extrabold">
            1 · Bring your show in
          </h2>
          <div className="grid gap-2 sm:grid-cols-3" role="group" aria-label="Source">
            {SOURCES.map((s) => (
              <button
                key={s.id}
                type="button"
                disabled={!live}
                aria-pressed={b?.source === s.id}
                onClick={() => connect(s.id)}
                className={cn(
                  "min-h-11 rounded-xl border p-3 text-left text-sm font-semibold disabled:opacity-50",
                  b?.source === s.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-background",
                )}
              >
                {s.label}
              </button>
            ))}
          </div>

          {b ? (
            <div className="space-y-3">
              <ol className="list-decimal space-y-1 pl-5 text-sm">
                {sourceOf(b.source).how.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ol>
              {b.source !== "camera" ? (
                <>
                  <CopyField id="ingest-url" label="Your stream URL" value={b.ingestUrl} />
                  {freshKey ? (
                    <CopyField
                      id="ingest-key"
                      label="Your stream key (shown once)"
                      value={freshKey}
                      secret
                    />
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Stream key {b.ingestKeyHint}. Pick the source again for a new key.
                    </p>
                  )}
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Camera publishing opens in this tab once LiveKit is connected.
                </p>
              )}
              <div className="flex flex-wrap items-center gap-3" role="status">
                <span
                  className={cn(
                    "inline-block size-3 rounded-full",
                    b.sourceLive ? "bg-live" : "bg-muted-foreground/40",
                  )}
                  aria-hidden
                />
                <span className="text-sm font-semibold">
                  {b.sourceLive ? "Your feed is arriving" : "Waiting for your feed"}
                </span>
                {demo ? (
                  <Button
                    variant="outline"
                    className="h-11"
                    onClick={() => dispatch({ type: "feedArrived", showId, live: !b.sourceLive })}
                  >
                    {b.sourceLive ? "Simulate feed drop" : "Simulate feed arriving"}
                  </Button>
                ) : null}
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Pick where the show comes from. A Zoom call or an OBS scene lands on the floor, and
              the sourcing agent listens to the room's audio.
            </p>
          )}
        </section>

        <section className="space-y-4 rounded-2xl border bg-card p-5" aria-labelledby="out">
          <h2 id="out" className="font-display text-2xl font-extrabold">
            2 · Restream it
          </h2>
          {restreaming.length ? (
            <ul className="divide-y rounded-xl border" aria-label="Restreaming now">
              {restreaming.map((id) => {
                const d = data.destinations.find((x) => x.id === id);
                return (
                  <li key={id} className="flex items-center gap-3 p-3">
                    <Radio className="size-4 text-live" aria-hidden />
                    <span className="min-w-0 flex-1 font-semibold">
                      {d?.label ?? "Removed platform"}
                    </span>
                    <Button
                      variant="outline"
                      className="h-11"
                      onClick={() => dispatch({ type: "stopRestream", showId, destinationId: id })}
                    >
                      <Square className="size-4" aria-hidden />
                      Stop
                    </Button>
                  </li>
                );
              })}
            </ul>
          ) : null}

          {idle.length ? (
            <fieldset>
              <legend className="text-sm font-medium">Send the show to</legend>
              <div className="mt-2 space-y-2">
                {idle.map((d) => {
                  const on = picked.includes(d.id);
                  return (
                    <div key={d.id} className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-pressed={on}
                        onClick={() =>
                          setPicked(on ? picked.filter((x) => x !== d.id) : [...picked, d.id])
                        }
                        className={cn(
                          "min-h-11 flex-1 rounded-xl border px-3 text-left text-sm",
                          on
                            ? "border-primary bg-primary text-primary-foreground"
                            : "bg-background",
                        )}
                      >
                        <span className="font-semibold">{d.label}</span>
                        <span className="ml-2 opacity-80">key {d.keyHint}</span>
                      </button>
                      <Button
                        variant="ghost"
                        className="h-11 w-11 p-0"
                        aria-label={`Remove ${d.label}`}
                        onClick={() => dispatch({ type: "removeDestination", id: d.id })}
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </Button>
                    </div>
                  );
                })}
              </div>
            </fieldset>
          ) : null}

          <Button className="h-11" onClick={propose} disabled={!live || !idle.length}>
            <Radio className="size-4" aria-hidden />
            Restream{" "}
            {picked.length ? `to ${picked.length} platform${picked.length === 1 ? "" : "s"}` : ""}
          </Button>
          {msg ? (
            <p className="text-sm font-semibold" role="status">
              {msg}
            </p>
          ) : null}

          {pending.map((r) => (
            <RequestCard key={r.id} r={r} />
          ))}

          <form onSubmit={addDest} className="space-y-3 border-t pt-4" aria-labelledby="add-dest">
            <h3 id="add-dest" className="font-semibold">
              Add a platform
            </h3>
            <div>
              <Label htmlFor="d-platform">Platform</Label>
              <select
                id="d-platform"
                className="mt-1.5 h-11 w-full rounded-md border bg-background px-3 text-base md:text-sm"
                value={platform}
                onChange={(e) => {
                  const p = e.target.value as PlatformId;
                  setPlatform(p);
                  setUrl(platformOf(p).url);
                }}
              >
                {PLATFORMS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-muted-foreground">{platformOf(platform).keyHelp}</p>
            </div>
            <div>
              <Label htmlFor="d-url">Platform stream URL</Label>
              <Input
                id="d-url"
                className="mt-1.5 h-11 font-mono text-base md:text-sm"
                value={url}
                placeholder="rtmps://…"
                onChange={(e) => setUrl(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="d-key">Platform stream key</Label>
              <Input
                id="d-key"
                type="password"
                autoComplete="off"
                className="mt-1.5 h-11 font-mono text-base md:text-sm"
                value={key}
                onChange={(e) => setKey(e.target.value)}
              />
            </div>
            <Button type="submit" variant="outline" className="h-11">
              Add platform
            </Button>
            {err ? (
              <p className="text-sm font-semibold text-danger" role="alert">
                {err}
              </p>
            ) : null}
          </form>
        </section>
      </div>
    </div>
  );
}

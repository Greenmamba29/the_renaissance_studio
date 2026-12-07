import { Bot, CreditCard, Radio, ShoppingBag, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useApp } from "@/store/context";
import type { ConnectionId } from "@/core/types";
import { PageHeader, Pill } from "@/components/app/kit";

const META: Record<ConnectionId, { name: string; icon: typeof Bot; what: string; needs: string }> =
  {
    zoom: {
      name: "Zoom (via Accio bridge)",
      icon: Video,
      what: "Reads your meetings, AI Companion summaries and recordings so the agent can prep and follow up on calls.",
      needs: "Already running on your PC as the Zoom bridge plugin.",
    },
    accio: {
      name: "Accio Work sourcing agent",
      icon: Bot,
      what: "Finds factory-direct suppliers and prices while a show runs.",
      needs: "Point the sourcing adapter at your Accio agent (server-side key).",
    },
    livekit: {
      name: "LiveKit Cloud",
      icon: Radio,
      what: "Real video rooms for shows, and hosting for the agent that listens in each room.",
      needs: "LiveKit Cloud project URL, API key and secret, stored as server secrets.",
    },
    medusa: {
      name: "Mercur on Medusa Cloud",
      icon: ShoppingBag,
      what: "Seller accounts, offers, orders, commissions and payouts.",
      needs: "Mercur backend URL and a publishable key, after deploying Mercur to Medusa Cloud.",
    },
    stripe: {
      name: "Stripe Connect",
      icon: CreditCard,
      what: "Pays sellers and takes the marketplace commission.",
      needs: "Connected through Mercur's Stripe Connect payout provider.",
    },
  };

export default function Connections() {
  const { data } = useApp();
  return (
    <div>
      <PageHeader
        title="Connections"
        sub="Each service runs in demo mode until its keys are added on the server. Nothing here holds a password or secret."
      />
      <ul className="grid gap-4 md:grid-cols-2">
        {data.connections.map((c) => {
          const m = META[c.id];
          return (
            <li key={c.id} className="flex flex-col rounded-2xl border bg-card p-5">
              <div className="flex items-center gap-3">
                <span className="grid size-11 place-items-center rounded-lg bg-muted">
                  <m.icon aria-hidden />
                </span>
                <h2 className="min-w-0 flex-1 font-semibold">{m.name}</h2>
                <Pill
                  t={c.status === "connected" ? "good" : c.status === "demo" ? "gold" : "neutral"}
                >
                  {c.status === "connected"
                    ? "Connected"
                    : c.status === "demo"
                      ? "Demo mode"
                      : "Not connected"}
                </Pill>
              </div>
              <p className="mt-3 text-sm">{m.what}</p>
              <p className="mt-2 text-sm text-muted-foreground">{c.detail}</p>
              <p className="mt-3 text-sm">
                <span className="font-semibold">To go live: </span>
                {m.needs}
              </p>
              {c.status !== "connected" ? (
                <Button
                  variant="outline"
                  className="mt-4 h-11 self-start"
                  disabled
                  title="Keys are added on the server, not in the browser"
                >
                  Waiting for keys
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

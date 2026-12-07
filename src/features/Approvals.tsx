import { useState } from "react";
import { useApp } from "@/store/context";
import { RequestCard } from "@/components/app/RequestCard";
import { Empty, PageHeader } from "@/components/app/kit";
import { cn } from "@/lib/utils";

export default function Approvals() {
  const { requests, pending } = useApp();
  const [tab, setTab] = useState<"waiting" | "history">("waiting");
  const history = requests.filter((r) => r.status !== "pending");
  const list = tab === "waiting" ? pending : history;
  return (
    <div>
      <PageHeader
        title="Approvals"
        sub="The agents propose; you decide. Quotes and accepted offers always need you and a note. Low-risk posts follow your policy."
      />
      <div
        className="mb-4 inline-flex rounded-lg bg-muted p-1"
        role="tablist"
        aria-label="Approvals"
      >
        {(["waiting", "history"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn(
              "min-h-11 rounded-md px-4 text-sm font-semibold",
              tab === t ? "bg-card shadow-sm" : "text-muted-foreground",
            )}
          >
            {t === "waiting" ? `Waiting (${pending.length})` : `History (${history.length})`}
          </button>
        ))}
      </div>
      {list.length ? (
        <div className="grid gap-4 xl:grid-cols-2">
          {list.map((r) => (
            <RequestCard key={r.id} r={r} />
          ))}
        </div>
      ) : (
        <Empty title={tab === "waiting" ? "You're all caught up" : "No decisions yet"}>
          {tab === "waiting" ? "New proposals appear here as the agents work your shows." : null}
        </Empty>
      )}
    </div>
  );
}

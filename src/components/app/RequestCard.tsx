import { useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { AGENTS } from "@/core/agent";
import type { Req } from "@/core/types";
import { canApprove, requiresNote } from "@/lib/approval";
import { useApp } from "@/store/context";
import { Pill, RiskPill, StatusPill, timeAgo } from "./kit";

export function RequestCard({ r }: { r: Req }) {
  const { dispatch } = useApp();
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const pending = r.status === "pending";
  const locked = !canApprove(r);
  const noteNeeded = requiresNote(r);
  const id = `note-${r.id}`;

  const act = (kind: "approve" | "deny" | "changes") => {
    setErr("");
    if (kind === "approve") {
      if (locked) return setErr("Fix the failed checks first: Guardian blocks this approval.");
      if (noteNeeded && !note.trim())
        return setErr("Add a note: money decisions need a reason on record.");
      dispatch({ type: "approve", id: r.id, note: note.trim() || undefined });
    } else {
      if (!note.trim())
        return setErr(kind === "deny" ? "Say why you're denying it." : "Say what should change.");
      dispatch(
        kind === "deny"
          ? { type: "deny", id: r.id, reason: note }
          : { type: "changes", id: r.id, note },
      );
    }
    setNote("");
  };

  return (
    <article className="rounded-xl border bg-card p-4" aria-label={r.title}>
      <div className="flex flex-wrap items-center gap-2">
        <Pill t="info">{AGENTS[r.agent] ?? r.agent}</Pill>
        <RiskPill risk={r.risk} />
        {r.stakes === "money" ? <Pill t="gold">Money</Pill> : null}
        <StatusPill status={r.status} />
        {r.revision > 1 ? <Pill>Revision {r.revision}</Pill> : null}
        <span className="ml-auto text-xs text-muted-foreground">{timeAgo(r.createdAt)}</span>
      </div>
      <h3 className="mt-2 font-semibold leading-snug">{r.title}</h3>

      {r.impact ? (
        <div className="mt-3 rounded-lg bg-muted p-3 text-sm">
          <p className="font-semibold">{r.impact.summary}</p>
          <dl className="mt-2 grid gap-1">
            {r.impact.changes.map((c) => (
              <div key={c.label} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                <dt className="text-muted-foreground">{c.label}</dt>
                <dd className="text-right">
                  <span className="text-muted-foreground line-through">{c.before}</span> →{" "}
                  <span className="font-semibold">{c.after}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}

      <ul className="mt-3 space-y-1 text-sm" aria-label="Guardian checks">
        {r.compliance.map((f) => (
          <li key={f.rule} className="flex gap-2">
            {f.ok ? (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-label="Passed" />
            ) : (
              <XCircle className="mt-0.5 size-4 shrink-0 text-danger" aria-label="Failed" />
            )}
            <span>{f.note}</span>
          </li>
        ))}
      </ul>

      {pending ? (
        <div className="mt-4 border-t pt-4">
          <Label htmlFor={id}>{noteNeeded ? "Note (required to approve)" : "Note"}</Label>
          <Textarea
            id={id}
            className="mt-1.5 min-h-20 text-base md:text-sm"
            placeholder={
              noteNeeded
                ? "Why this is right, e.g. margin checked against the factory price"
                : "Optional"
            }
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          {err ? (
            <p className="mt-2 text-sm font-semibold text-danger" role="alert">
              {err}
            </p>
          ) : null}
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Button
              className="col-span-2 h-11 bg-success text-success-foreground hover:bg-success/90 sm:col-span-1"
              onClick={() => act("approve")}
              disabled={locked}
              aria-disabled={locked}
            >
              Approve
            </Button>
            <Button variant="outline" className="h-11" onClick={() => act("changes")}>
              Request changes
            </Button>
            <Button
              className="h-11 bg-danger text-danger-foreground hover:bg-danger/90"
              onClick={() => act("deny")}
            >
              Deny
            </Button>
          </div>
          {locked ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Approve is locked while a Guardian check fails.
            </p>
          ) : null}
        </div>
      ) : r.decision ? (
        <p className="mt-3 text-sm text-muted-foreground">
          {r.decision.by}
          {r.decision.note ? `: ${r.decision.note}` : ""}
        </p>
      ) : null}
    </article>
  );
}

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { Risk, Status } from "@/core/hil";
import type { QuoteStatus, SampleStatus } from "@/core/types";

export function Brand({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <img src="/favicon.svg" alt="" width={32} height={32} className="h-8 w-8 rounded-lg" />
      <span className="font-display text-lg font-extrabold leading-none">The Renaissance</span>
    </span>
  );
}

export function PageHeader({
  title,
  sub,
  action,
}: {
  title: string;
  sub?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-display text-3xl font-extrabold leading-tight md:text-4xl">{title}</h1>
        {sub ? <p className="mt-1 max-w-prose text-muted-foreground">{sub}</p> : null}
      </div>
      {action}
    </header>
  );
}

const tone = {
  neutral: "bg-muted text-foreground",
  good: "bg-success/12 text-success",
  warn: "bg-warning/15 text-warning",
  bad: "bg-danger/12 text-danger",
  gold: "bg-accent text-accent-foreground",
  info: "bg-primary/10 text-primary",
} as const;

export function Pill({
  children,
  t = "neutral",
  className,
}: {
  children: ReactNode;
  t?: keyof typeof tone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold",
        tone[t],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function RiskPill({ risk }: { risk: Risk }) {
  return (
    <Pill t={risk === "high" ? "bad" : risk === "medium" ? "warn" : "good"}>
      {risk === "high" ? "High risk" : risk === "medium" ? "Medium risk" : "Low risk"}
    </Pill>
  );
}

const STATUS_LABEL: Record<Status, string> = {
  pending: "Waiting for you",
  approved: "Approved",
  denied: "Denied",
  changes_requested: "Changes requested",
  auto_approved: "Auto-approved",
};
export function StatusPill({ status }: { status: Status }) {
  return (
    <Pill
      t={
        status === "pending"
          ? "gold"
          : status === "denied"
            ? "bad"
            : status === "changes_requested"
              ? "warn"
              : "good"
      }
    >
      {STATUS_LABEL[status]}
    </Pill>
  );
}

const QUOTE_LABEL: Record<QuoteStatus, string> = {
  draft: "Draft",
  awaiting_approval: "Awaiting approval",
  sent: "Sent",
  accepted: "Accepted",
  declined: "Declined",
};
export function QuotePill({ status }: { status: QuoteStatus }) {
  return (
    <Pill
      t={
        status === "accepted"
          ? "good"
          : status === "declined"
            ? "bad"
            : status === "sent"
              ? "info"
              : "gold"
      }
    >
      {QUOTE_LABEL[status]}
    </Pill>
  );
}

const SAMPLE_LABEL: Record<SampleStatus, string> = {
  none: "No sample",
  requested: "Sample requested",
  shipped: "Sample shipped",
  received: "Sample received",
};
export const sampleLabel = (s: SampleStatus) => SAMPLE_LABEL[s];

export function SampleNote({
  children = "Sample data: names, prices and suppliers are examples until your accounts are connected.",
}: {
  children?: ReactNode;
}) {
  return <p className="text-xs text-muted-foreground">{children}</p>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed p-8 text-center">
      <p className="font-semibold">{title}</p>
      {children ? <div className="mt-1 text-sm text-muted-foreground">{children}</div> : null}
    </div>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-2xl font-extrabold tabular-nums">{value}</p>
      {sub ? <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p> : null}
    </div>
  );
}

export function timeAgo(iso: string, now = Date.now()): string {
  const m = Math.round((now - Date.parse(iso)) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

export function whenLabel(iso: string, now = Date.now()): string {
  const d = new Date(iso);
  const days = Math.floor((Date.parse(iso) - now) / 86_400_000);
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (days <= 0 && d.getDate() === new Date(now).getDate()) return `Today, ${time}`;
  if (days <= 1) return `Tomorrow, ${time}`;
  return `${d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}, ${time}`;
}

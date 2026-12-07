import { useApp } from "@/store/context";
import { Empty, PageHeader, timeAgo } from "@/components/app/kit";

export default function Activity() {
  const { audit } = useApp();
  return (
    <div>
      <PageHeader
        title="Activity"
        sub="Every proposal, Guardian check and decision in this workspace, newest first."
      />
      {audit.length ? (
        <ol className="divide-y rounded-2xl border bg-card">
          {audit.map((e) => (
            <li
              key={e.id}
              className="grid gap-1 p-4 sm:grid-cols-[160px_minmax(0,1fr)_auto] sm:items-baseline"
            >
              <span className="font-semibold">{e.actor}</span>
              <span>
                <span className="text-muted-foreground">{e.action}</span> · {e.detail}
              </span>
              <span className="whitespace-nowrap text-xs text-muted-foreground">
                {timeAgo(e.at)}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <Empty title="No activity yet" />
      )}
    </div>
  );
}

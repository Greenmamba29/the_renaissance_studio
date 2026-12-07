import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { Moon, MoreHorizontal, Sun, X } from "lucide-react";
import { useApp } from "@/store/context";
import { cn } from "@/lib/utils";
import { NAV } from "./nav";
import { Brand } from "./kit";

function Badge({ n }: { n: number }) {
  if (!n) return null;
  return (
    <span
      className="ml-auto min-w-5 rounded-full bg-gold px-1.5 text-center text-xs font-bold tabular-nums text-gold-foreground"
      aria-label={`${n} waiting`}
    >
      {n}
    </span>
  );
}

export default function Layout({ children }: { children: ReactNode }) {
  const { pending, profile, org, orgs, dispatch, state } = useApp();
  const dark = state.theme === "dark";
  const path = useLocation({ select: (l) => l.pathname });
  const nav = useNavigate();
  const [more, setMore] = useState(false);
  const bare = path === "/welcome";

  useEffect(() => {
    if (!profile.onboarded && !bare) void nav({ to: "/welcome", replace: true });
  }, [profile.onboarded, bare, nav]);
  useEffect(() => {
    setMore(false);
  }, [path]);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", dark ? "#0d1738" : "#13286e");
  }, [dark]);

  if (bare) return <main className="min-h-screen">{children}</main>;
  const active = (to: string) => path === to || path.startsWith(`${to}/`);
  const toggle = (
    <button
      type="button"
      onClick={() => dispatch({ type: "setTheme", theme: dark ? "light" : "dark" })}
      className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-sidebar-accent"
      aria-label="Toggle dark mode"
      aria-pressed={dark}
    >
      {dark ? <Sun className="size-5" aria-hidden /> : <Moon className="size-5" aria-hidden />}
    </button>
  );

  return (
    <div className="min-h-screen md:grid md:grid-cols-[248px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-screen flex-col bg-sidebar p-4 text-sidebar-foreground md:flex">
        <div className="mb-6 flex items-center justify-between gap-2">
          <Link
            to="/floor"
            className="flex min-h-11 items-center rounded-lg p-1"
            aria-label="The Renaissance home"
          >
            <Brand />
          </Link>
          {toggle}
        </div>
        <nav aria-label="Primary" className="flex flex-col gap-1">
          {NAV.map((n) => (
            <Link
              key={n.to}
              to={n.to}
              className={cn(
                "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-semibold transition-colors",
                active(n.to)
                  ? "bg-sidebar-primary text-sidebar-primary-foreground"
                  : "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
              )}
            >
              <n.icon aria-hidden /> {n.label}{" "}
              {n.to === "/approvals" ? <Badge n={pending.length} /> : null}
            </Link>
          ))}
        </nav>
        <div className="mt-auto space-y-2 text-sm">
          <label htmlFor="ws" className="block text-xs opacity-80">
            Workspace
          </label>
          <select
            id="ws"
            value={org.id}
            onChange={(e) => dispatch({ type: "switchOrg", orgId: e.target.value })}
            className="h-11 w-full rounded-lg border border-sidebar-border bg-sidebar-accent px-2 text-sidebar-accent-foreground"
          >
            {orgs.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
          <p className="truncate opacity-80">
            {profile.name || "Guest"}
            {profile.company ? ` · ${profile.company}` : ""}
          </p>
        </div>
      </aside>

      <div className="min-w-0 pb-[calc(76px+env(safe-area-inset-bottom))] md:pb-0">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 bg-sidebar px-4 pb-3 pt-[calc(12px+env(safe-area-inset-top))] text-sidebar-foreground md:hidden">
          <Link
            to="/floor"
            className="flex min-h-11 items-center"
            aria-label="The Renaissance home"
          >
            <Brand />
          </Link>
          <span className="flex min-w-0 items-center gap-1">
            <span className="truncate text-xs opacity-80">{org.name}</span>
            {toggle}
          </span>
        </header>
        <main className="mx-auto w-full max-w-6xl px-4 py-5 md:px-8 md:py-8">{children}</main>
      </div>

      <nav
        aria-label="Tabs"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {NAV.filter((n) => n.primary).map((n) => (
          <Link
            key={n.to}
            to={n.to}
            className={cn(
              "relative flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-semibold",
              active(n.to) ? "text-primary" : "text-muted-foreground",
            )}
          >
            <n.icon aria-hidden className="size-5" />
            {n.label}
            {n.to === "/approvals" && pending.length ? (
              <span className="absolute right-[22%] top-2 min-w-5 rounded-full bg-gold px-1 text-center text-[11px] font-bold text-gold-foreground">
                {pending.length}
              </span>
            ) : null}
          </Link>
        ))}
        <button
          type="button"
          onClick={() => setMore(true)}
          className="flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-semibold text-muted-foreground"
          aria-haspopup="dialog"
        >
          <MoreHorizontal aria-hidden className="size-5" />
          More
        </button>
      </nav>

      {more ? (
        <div
          className="fixed inset-0 z-50 md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="More"
        >
          <button
            type="button"
            className="absolute inset-0 bg-overlay"
            aria-label="Close menu"
            onClick={() => setMore(false)}
          />
          <div className="absolute inset-x-0 bottom-0 rounded-t-2xl bg-card p-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
            <div className="mb-2 flex items-center justify-between">
              <p className="font-semibold">More</p>
              <button
                type="button"
                onClick={() => setMore(false)}
                className="grid size-11 place-items-center rounded-lg"
                aria-label="Close"
              >
                <X />
              </button>
            </div>
            {NAV.filter((n) => !n.primary).map((n) => (
              <Link
                key={n.to}
                to={n.to}
                className="flex min-h-12 items-center gap-3 rounded-lg px-2 font-semibold hover:bg-muted"
              >
                <n.icon aria-hidden />
                {n.label}
              </Link>
            ))}
            <label htmlFor="ws-m" className="mt-3 block text-xs text-muted-foreground">
              Workspace
            </label>
            <select
              id="ws-m"
              value={org.id}
              onChange={(e) => dispatch({ type: "switchOrg", orgId: e.target.value })}
              className="mt-1 h-11 w-full rounded-lg border bg-background px-2 text-base"
            >
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      ) : null}
    </div>
  );
}

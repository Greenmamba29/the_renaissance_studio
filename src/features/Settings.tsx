import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { useApp } from "@/store/context";
import { PageHeader } from "@/components/app/kit";

const ROLE: Record<string, string> = {
  wholesaler: "Wholesaler",
  creator_wholesaler: "Creator who sells wholesale",
  small_business: "Small business buyer",
  large_company: "Large company buyer",
};

export default function Settings() {
  const { profile, policy, dispatch, org } = useApp();
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="max-w-2xl">
      <PageHeader title="Settings" />
      <section className="rounded-2xl border bg-card p-5">
        <h2 className="font-semibold">Profile</h2>
        <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Name</dt>
            <dd>{profile.name || "Not set"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Company</dt>
            <dd>{profile.company || "Not set"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Role</dt>
            <dd>{ROLE[profile.role] ?? profile.role}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Categories</dt>
            <dd>{profile.categories.join(", ") || "All"}</dd>
          </div>
        </dl>
        <Button asChild variant="outline" className="mt-4 h-11">
          <Link to="/welcome">Redo onboarding</Link>
        </Button>
      </section>
      <section className="mt-5 rounded-2xl border bg-card p-5">
        <h2 className="font-semibold">Approval policy for {org.name}</h2>
        <div className="mt-3 flex items-center justify-between gap-4">
          <Label htmlFor="auto-low" className="text-sm font-normal">
            Let the agent post low-risk findings to the room without asking (sourcing cards). Quotes
            and accepted offers always wait for you.
          </Label>
          <Switch
            id="auto-low"
            className="h-11 w-[60px] border-[12px] bg-clip-padding"
            checked={policy.autoApprove.low}
            onCheckedChange={(on) => dispatch({ type: "setAutoLow", on })}
          />
        </div>
      </section>
      <section className="mt-5 rounded-2xl border bg-card p-5">
        <h2 className="font-semibold">Demo data</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Resets shows, quotes and approvals in both workspaces. Your profile stays.
        </p>
        {confirm ? (
          <div className="mt-3 flex gap-2">
            <Button
              className="h-11 bg-danger text-danger-foreground hover:bg-danger/90"
              onClick={() => {
                dispatch({ type: "reset" });
                setConfirm(false);
              }}
            >
              Yes, reset
            </Button>
            <Button variant="outline" className="h-11" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
          </div>
        ) : (
          <Button variant="outline" className="mt-3 h-11" onClick={() => setConfirm(true)}>
            Reset demo data
          </Button>
        )}
      </section>
    </div>
  );
}

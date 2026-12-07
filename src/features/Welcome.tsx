import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Building2, Check, Megaphone, Store, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CATEGORIES } from "@/core/mock";
import type { Profile, Role, VolumeBand } from "@/core/types";
import { useApp } from "@/store/context";
import { cn } from "@/lib/utils";
import { Brand } from "@/components/app/kit";

const ROLES: { id: Role; title: string; sub: string; icon: typeof Truck }[] = [
  {
    id: "wholesaler",
    title: "I sell wholesale",
    sub: "Lots, pallets and case packs to business buyers",
    icon: Truck,
  },
  {
    id: "creator_wholesaler",
    title: "I'm a creator who sells wholesale",
    sub: "Your audience buys in bulk on your shows",
    icon: Megaphone,
  },
  {
    id: "small_business",
    title: "I buy for a small business",
    sub: "Restock in bulk and compare factory prices",
    icon: Store,
  },
  {
    id: "large_company",
    title: "I buy for a large company",
    sub: "Run supply calls with quotes and samples",
    icon: Building2,
  },
];
const BANDS: { id: VolumeBand; label: string }[] = [
  { id: "under_10k", label: "Under $10k" },
  { id: "10k_50k", label: "$10k–$50k" },
  { id: "50k_250k", label: "$50k–$250k" },
  { id: "250k_1m", label: "$250k–$1M" },
  { id: "over_1m", label: "Over $1M" },
];

export default function Welcome() {
  const { dispatch, profile } = useApp();
  const nav = useNavigate();
  const [step, setStep] = useState(0);
  const [p, setP] = useState<Profile>(profile.onboarded ? profile : { ...profile, categories: [] });
  const finish = () => {
    dispatch({ type: "onboard", profile: p });
    void nav({ to: "/floor" });
  };
  const toggleCat = (c: string) =>
    setP((x) => ({
      ...x,
      categories: x.categories.includes(c)
        ? x.categories.filter((y) => y !== c)
        : [...x.categories, c],
    }));

  return (
    <div className="mx-auto flex min-h-screen max-w-xl flex-col px-5 pb-[calc(20px+env(safe-area-inset-bottom))] pt-[calc(20px+env(safe-area-inset-top))]">
      <div className="mb-6 flex items-center justify-between">
        {step > 0 ? (
          <button
            type="button"
            onClick={() => setStep(step - 1)}
            className="flex min-h-11 items-center gap-1 text-sm font-semibold text-muted-foreground"
          >
            <ArrowLeft className="size-4" />
            Back
          </button>
        ) : (
          <span className="flex min-h-11 items-center">
            <Brand />
          </span>
        )}
        <span className="text-sm text-muted-foreground">Step {step + 1} of 3</span>
      </div>
      <div
        className="mb-8 h-1.5 rounded-full bg-muted"
        role="progressbar"
        aria-valuemin={1}
        aria-valuemax={3}
        aria-valuenow={step + 1}
        aria-label="Onboarding progress"
      >
        <div
          className="h-full rounded-full bg-primary transition-all"
          style={{ width: `${((step + 1) / 3) * 100}%` }}
        />
      </div>

      {step === 0 ? (
        <section className="flex-1" aria-labelledby="q1">
          <h1 id="q1" className="font-display text-3xl font-extrabold">
            What brings you to the floor?
          </h1>
          <p className="mt-2 text-muted-foreground">Pick one. You can buy and sell either way.</p>
          <div className="mt-6 grid gap-3" role="radiogroup" aria-labelledby="q1">
            {ROLES.map((r) => {
              const on = p.role === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setP({ ...p, role: r.id })}
                  className={cn(
                    "flex min-h-20 items-center gap-4 rounded-xl border-2 bg-card p-4 text-left transition-colors",
                    on ? "border-primary" : "border-transparent shadow-sm hover:border-border",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-11 shrink-0 place-items-center rounded-lg",
                      on ? "bg-primary text-primary-foreground" : "bg-muted",
                    )}
                  >
                    <r.icon aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-semibold">{r.title}</span>
                    <span className="block text-sm text-muted-foreground">{r.sub}</span>
                  </span>
                  {on ? <Check className="ml-auto shrink-0 text-primary" aria-hidden /> : null}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {step === 1 ? (
        <section className="flex-1" aria-labelledby="q2">
          <h1 id="q2" className="font-display text-3xl font-extrabold">
            What do you trade?
          </h1>
          <p className="mt-2 text-muted-foreground">
            We use this to show you the right live shows first.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            {CATEGORIES.map((c) => {
              const on = p.categories.includes(c);
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleCat(c)}
                  className={cn(
                    "min-h-11 rounded-full border-2 px-4 text-sm font-semibold",
                    on ? "border-primary bg-primary text-primary-foreground" : "bg-card",
                  )}
                >
                  {c}
                </button>
              );
            })}
          </div>
          <h2 className="mt-8 font-semibold">Monthly buying or selling volume</h2>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {BANDS.map((b) => (
              <button
                key={b.id}
                type="button"
                aria-pressed={p.volumeBand === b.id}
                onClick={() => setP({ ...p, volumeBand: b.id })}
                className={cn(
                  "min-h-12 rounded-xl border-2 bg-card px-3 text-sm font-semibold",
                  p.volumeBand === b.id ? "border-primary" : "border-transparent shadow-sm",
                )}
              >
                {b.label}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {step === 2 ? (
        <section className="flex-1" aria-labelledby="q3">
          <h1 id="q3" className="font-display text-3xl font-extrabold">
            Last thing: who's trading?
          </h1>
          <p className="mt-2 text-muted-foreground">
            Shown on your quotes and offers. Both are optional.
          </p>
          <div className="mt-6 space-y-4">
            <div>
              <Label htmlFor="ob-name">Your name</Label>
              <Input
                id="ob-name"
                className="mt-1.5 h-12 text-base"
                autoComplete="name"
                value={p.name}
                onChange={(e) => setP({ ...p, name: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="ob-co">Company</Label>
              <Input
                id="ob-co"
                className="mt-1.5 h-12 text-base"
                autoComplete="organization"
                value={p.company}
                onChange={(e) => setP({ ...p, company: e.target.value })}
              />
            </div>
          </div>
          <div className="mt-8 rounded-xl bg-accent p-4 text-sm text-accent-foreground">
            <p className="font-semibold">How the agent works for you</p>
            <p className="mt-1">
              During a show, the sourcing agent hears what buyers ask for and finds factory prices.
              It drafts quotes, and nothing is sent until you approve it.
            </p>
          </div>
        </section>
      ) : null}

      <div className="mt-8 flex gap-3">
        {step < 2 ? (
          <>
            <Button variant="ghost" className="h-12 flex-1" onClick={() => setStep(step + 1)}>
              Skip
            </Button>
            <Button className="h-12 flex-[2] text-base" onClick={() => setStep(step + 1)}>
              Continue
            </Button>
          </>
        ) : (
          <Button className="h-12 w-full text-base" onClick={finish}>
            Enter the floor
          </Button>
        )}
      </div>
    </div>
  );
}

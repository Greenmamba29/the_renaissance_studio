import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CATEGORIES } from "@/core/mock";
import { count, money } from "@/core/pricing";
import { useApp } from "@/store/context";
import { PageHeader, Pill, SampleNote, whenLabel } from "@/components/app/kit";
import { cn } from "@/lib/utils";

function localInput(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export default function Studio() {
  const { data, dispatch, org, profile } = useApp();
  const host = profile.company || org.name;
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [when, setWhen] = useState(() => localInput(new Date(Date.now() + 86_400_000)));
  const [picked, setPicked] = useState<string[]>([]);
  const [msg, setMsg] = useState("");
  const [lot, setLot] = useState({
    title: "",
    category: CATEGORIES[0] as string,
    unitPrice: "",
    floorPrice: "",
    units: "",
    moq: "",
    unitLabel: "unit",
  });
  const [lotErr, setLotErr] = useState("");
  const mine = data.shows.filter((s) => s.host === host || s.host === org.name);

  const schedule = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return setMsg("Give the show a title.");
    if (!picked.length) return setMsg("Pick at least one lot to sell.");
    dispatch({
      type: "scheduleShow",
      show: {
        title: title.trim(),
        host,
        category,
        startsAt: new Date(when).toISOString(),
        lotIds: picked,
        currentLotId: picked[0],
        aiDisclosed: true,
      },
    });
    setTitle("");
    setPicked([]);
    setMsg("Scheduled. It's listed on the floor under Coming up.");
  };
  const addLot = (e: FormEvent) => {
    e.preventDefault();
    const n = {
      unitPrice: Number(lot.unitPrice),
      floorPrice: Number(lot.floorPrice),
      units: Number(lot.units.replace(/,/g, "")),
      moq: Number(lot.moq.replace(/,/g, "")),
    };
    if (
      !lot.title.trim() ||
      !(n.unitPrice > 0) ||
      !(n.floorPrice > 0) ||
      !(n.units > 0) ||
      !(n.moq > 0)
    )
      return setLotErr("Fill every field with a number above zero.");
    if (n.floorPrice > n.unitPrice)
      return setLotErr("Your floor price can't be above the list price.");
    dispatch({
      type: "addLot",
      lot: {
        title: lot.title.trim(),
        category: lot.category,
        unitLabel: lot.unitLabel.trim() || "unit",
        ...n,
      },
    });
    setLot({ ...lot, title: "", unitPrice: "", floorPrice: "", units: "", moq: "" });
    setLotErr("");
  };

  return (
    <div>
      <PageHeader
        title="Studio"
        sub="Schedule shows and list the lots you'll sell. The floor price is private: the deal desk never accepts below it."
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={schedule}
          className="space-y-4 rounded-2xl border bg-card p-5"
          aria-labelledby="sch"
        >
          <h2 id="sch" className="font-display text-2xl font-extrabold">
            Schedule a show
          </h2>
          <div>
            <Label htmlFor="s-title">Show title</Label>
            <Input
              id="s-title"
              className="mt-1.5 h-11 text-base md:text-sm"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Restaurant restock: cups and trays"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="s-cat">Category</Label>
              <select
                id="s-cat"
                className="mt-1.5 h-11 w-full rounded-md border bg-background px-3 text-base md:text-sm"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="s-when">Starts</Label>
              <Input
                id="s-when"
                type="datetime-local"
                className="mt-1.5 h-11 text-base md:text-sm"
                value={when}
                onChange={(e) => setWhen(e.target.value)}
              />
            </div>
          </div>
          <fieldset>
            <legend className="text-sm font-medium">Lots to sell</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {data.lots.map((l) => {
                const on = picked.includes(l.id);
                return (
                  <button
                    key={l.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      setPicked(on ? picked.filter((x) => x !== l.id) : [...picked, l.id])
                    }
                    className={cn(
                      "min-h-11 rounded-full border px-3 text-sm",
                      on ? "border-primary bg-primary text-primary-foreground" : "bg-background",
                    )}
                  >
                    {l.title.split(",")[0]}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <p className="text-sm text-muted-foreground">
            The room is told an AI sourcing assistant is listening when the show starts.
          </p>
          <Button type="submit" className="h-11">
            Schedule show
          </Button>
          {msg ? (
            <p className="text-sm font-semibold" role="status">
              {msg}
            </p>
          ) : null}
        </form>

        <form
          onSubmit={addLot}
          className="space-y-4 rounded-2xl border bg-card p-5"
          aria-labelledby="lots"
        >
          <h2 id="lots" className="font-display text-2xl font-extrabold">
            Add a lot
          </h2>
          <div>
            <Label htmlFor="l-title">What you're selling</Label>
            <Input
              id="l-title"
              className="mt-1.5 h-11 text-base md:text-sm"
              value={lot.title}
              onChange={(e) => setLot({ ...lot, title: e.target.value })}
              placeholder="e.g. 12 oz paper bowls, case of 500"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="l-price">List price ($/unit)</Label>
              <Input
                id="l-price"
                inputMode="decimal"
                className="mt-1.5 h-11 text-base md:text-sm"
                value={lot.unitPrice}
                onChange={(e) => setLot({ ...lot, unitPrice: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="l-floor">Floor price ($/unit)</Label>
              <Input
                id="l-floor"
                inputMode="decimal"
                className="mt-1.5 h-11 text-base md:text-sm"
                value={lot.floorPrice}
                onChange={(e) => setLot({ ...lot, floorPrice: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="l-units">Units available</Label>
              <Input
                id="l-units"
                inputMode="numeric"
                className="mt-1.5 h-11 text-base md:text-sm"
                value={lot.units}
                onChange={(e) => setLot({ ...lot, units: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="l-moq">Minimum order</Label>
              <Input
                id="l-moq"
                inputMode="numeric"
                className="mt-1.5 h-11 text-base md:text-sm"
                value={lot.moq}
                onChange={(e) => setLot({ ...lot, moq: e.target.value })}
              />
            </div>
          </div>
          <Button type="submit" variant="outline" className="h-11">
            Add lot
          </Button>
          {lotErr ? (
            <p className="text-sm font-semibold text-danger" role="alert">
              {lotErr}
            </p>
          ) : null}
        </form>
      </div>

      <h2 className="mb-3 mt-8 font-display text-2xl font-extrabold">Your shows</h2>
      <ul className="divide-y rounded-2xl border bg-card">
        {mine.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{s.title}</p>
              <p className="text-sm text-muted-foreground">
                {s.lotIds.length} lot{s.lotIds.length === 1 ? "" : "s"} ·{" "}
                {s.status === "live" ? "Live now" : whenLabel(s.startsAt)}
              </p>
            </div>
            {s.status === "live" ? <Pill t="bad">Live</Pill> : <Pill>Scheduled</Pill>}
            <Button asChild variant="outline" className="h-11">
              <Link to="/live/$showId" params={{ showId: s.id }}>
                {s.status === "live" ? "Open" : "Preview"}
              </Link>
            </Button>
            <Button asChild className="h-11">
              <Link
                to="/go-live/$showId"
                params={{ showId: s.id }}
                aria-label={`Go Live: ${s.title}`}
              >
                Go Live
              </Link>
            </Button>
          </li>
        ))}
      </ul>

      <h2 className="mb-3 mt-8 font-display text-2xl font-extrabold">Lots</h2>
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="p-3 font-semibold">Lot</th>
              <th className="p-3 text-right font-semibold">List</th>
              <th className="p-3 text-right font-semibold">Floor</th>
              <th className="p-3 text-right font-semibold">Units</th>
              <th className="p-3 text-right font-semibold">MOQ</th>
            </tr>
          </thead>
          <tbody>
            {data.lots.map((l) => (
              <tr key={l.id} className="border-b last:border-0">
                <td className="p-3">{l.title}</td>
                <td className="p-3 text-right tabular-nums">{money(l.unitPrice, true)}</td>
                <td className="p-3 text-right tabular-nums">{money(l.floorPrice, true)}</td>
                <td className="p-3 text-right tabular-nums">{count(l.units)}</td>
                <td className="p-3 text-right tabular-nums">{count(l.moq)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-6">
        <SampleNote />
      </div>
    </div>
  );
}

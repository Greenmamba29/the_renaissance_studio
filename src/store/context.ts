import { createContext, useContext, type Dispatch } from "react";
import { ORGS } from "@/core/mock";
import type { Action, State } from "@/core/state";

// Context and hook live apart from the provider so dev refresh of state logic keeps the context identity.
export const Ctx = createContext<{ state: State; dispatch: Dispatch<Action> } | null>(null);

export function useApp() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useApp outside provider");
  const org = ORGS.find((o) => o.id === c.state.orgId) ?? ORGS[0];
  const q = c.state.orgs[c.state.orgId];
  if (!org || !q) throw new Error(`Unknown workspace ${c.state.orgId}`);
  const pending = q.requests.filter((r) => r.status === "pending");
  return {
    ...c,
    org,
    orgs: ORGS,
    data: q.data,
    requests: q.requests,
    audit: q.audit,
    policy: q.policy,
    pending,
    profile: c.state.profile,
  };
}

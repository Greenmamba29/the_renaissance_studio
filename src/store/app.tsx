import {
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
} from "react";
import { STORAGE_KEY, fresh, isState, reducer, type Action, type State } from "@/core/state";
import type { KeyValueStore } from "@/core/storage";
import { webStorage } from "@/platform/web/storage";
import { Ctx } from "./context";

type HydratableAction = Action | { type: "hydrate"; state: State };

function rootReducer(state: State, a: HydratableAction): State {
  return a.type === "hydrate" ? a.state : reducer(state, a);
}

/** Thin React binding over the pure core: fresh demo first, then async hydrate from the platform store. */
export function AppProvider({
  children,
  storage = webStorage,
}: {
  children: ReactNode;
  storage?: KeyValueStore;
}) {
  const [state, dispatch] = useReducer(rootReducer, undefined, () => fresh());
  const [ready, setReady] = useState(false);
  const hydrated = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void storage.get(STORAGE_KEY).then((raw) => {
      if (cancelled) return;
      if (raw) {
        try {
          const parsed: unknown = JSON.parse(raw);
          if (isState(parsed)) dispatch({ type: "hydrate", state: parsed });
        } catch {
          /* corrupt entry: keep the fresh demo */
        }
      }
      hydrated.current = true;
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [storage]);

  useEffect(() => {
    if (hydrated.current) void storage.set(STORAGE_KEY, JSON.stringify(state));
  }, [state, storage]);

  const value = useMemo(() => ({ state, dispatch: dispatch as Dispatch<Action> }), [state]);
  if (!ready)
    return (
      <div
        className="flex min-h-screen items-center justify-center text-sm text-muted-foreground"
        role="status"
      >
        Opening the floor…
      </div>
    );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

The Renaissance code-intake protocol
Layers:
- src/core/: pure TS domain logic (types, rules, reducer, HIL engine, agents, adapters, tokens).
  No React, DOM, TanStack, window, or localStorage. Relative imports with .ts extensions and `import type`,
  so it runs on plain Node tests and Metro (Expo). Shared with the Expo app.
- src/platform/web/: web implementations of core interfaces (storage, clipboard, service worker).
- src/store/: context.ts (Ctx + useApp) and the provider only (HMR-safe split).
- src/components/app/: app UI. src/components/ui/ stays stock shadcn.
- src/features/: page bodies. src/routes/: thin file routes (component + head only).
Platform services: declare the interface in src/core/, implement it per platform. Core never imports platform code.
Incoming code (Claude, contractor, Lovable):
- tsc 0 errors under the strict tsconfig; no new `any`, and no `!` or `as` without a comment explaining why.
- Never edit src/routeTree.gen.ts by hand. Never overwrite server.ts, start.ts, router.tsx, src/lib/error-*.
- Every new feature adds a test-script line to OSA_SPEC.md.
- Approval gate is untouchable: quote.send, offer.accept and stream.restream always need a human with a note; failed Guardian checks lock Approve.
- LiveKit only via src/lib/livekit.server.ts and /api/live/*; no credentials in any client; full stream keys never saved in the browser.
- Demo stores (preview without a backend): build state lazily on first call, never while modules compose; reads snapshot when called and resolve in call order (osa-kit/core/demo-latency.ts), never clone-on-resolve with random delays.
- Colors only via tokens in src/styles.css; run sync:tokens after changing them; check:contrast must pass.
Mobile: 44px targets, 16px inputs, bottom tabs below md, cards not tables below md, safe-area insets.
Change discipline: no redesigns, renames, or dependency swaps unless asked. Batch related fixes. Keep OSA_SPEC.md current.
- Never fetch an endpoint the signed-in role can't use: gate the request, not only the render (a 403 is a console error; M6 fails). Careerplacego 2026-11-20.
- Async hydration from storage: do the async work first, then dispatch the saved state once, guarded by a `cancelled` flag. React's dev double-mount otherwise lets a stale dispatch overwrite it. Careerplacego 2026-11-20.
- Opt-in demo scenarios (`?demo=<id>`) live in their own module, loaded with a dynamic import, with a persistent banner; the generic bundle must not contain their text (a test greps the statically loaded files). Careerplacego 2026-11-20.
- Aggregates about people: hide any count from 1 to k-1 (k = 5), hide a second cell when one could be worked out from a total, and hide a RATE whose denominator is under k even when the group is larger. Careerplacego 2026-11-20.
- CSV exports neutralise cells starting with = + - @ (prefix '), so a name from an import can't run as a spreadsheet formula. Careerplacego 2026-11-20.
- A guard repeated at two layers (e.g. consent checked at queue time and again at publish) needs its own test at each layer; an outer check otherwise hides a broken inner one. Careerplacego quadrant-link 2026-11-20.
- Plane ingest is all-or-nothing per batch: send a new event kind in its own batch until the plane's manifest declares it, so an old manifest's 422 can't take heartbeats down with it. Careerplacego quadrant-link 2026-11-20.

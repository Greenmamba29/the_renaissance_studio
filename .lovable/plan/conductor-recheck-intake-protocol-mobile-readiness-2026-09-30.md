# Conductor — Recheck, Intake Protocol, Mobile Readiness

## 1. Findings

| Sev | Area | File:line | Issue | Fix |
|---|---|---|---|---|
| high | Security | `components/app/RequestCard.tsx:24`, `features/Emails.tsx:30` | Email body rendered with `dangerouslySetInnerHTML`, not sanitized. Safe for app-generated HTML today, unsafe once live Mautic data arrives | Add a shared `renderEmailPreview()` that sanitizes (DOMPurify) and handles token substitution; use it in both places |
| high | Data / tenancy | `store/app.tsx:139` | `JSON.parse(raw) as State` trusts localStorage. A stale or corrupted shape crashes `orgOf` or leaks across a schema change | Version the key and validate the shape (orgId exists in `orgs`, every ORGS entry present); on mismatch, fall back to `fresh()` |
| medium | Type safety | `agents/team.ts:172` | `(payload as { emailId: number })` cast hides unhandled payload kinds | Narrow using `payload.kind === "email.send"` |
| medium | Type safety | `lib/segments.ts:8` | `f.field as keyof Contact` lets any string index Contact | Type `SegmentFilter.field` as a union of allowed keys |
| medium | Type safety | `lib/mautic.ts:18` | `res.json() as Promise<T>` has no runtime check on live data | Acceptable for mock mode. Add zod parsing in the live proxy mapper |
| low | Type safety | `store/app.tsx:65`, `:90`, `:193` | `queue.shift()!` and `ORGS[0]!` | Justified: the loop guard ensures non-empty, and ORGS is a static non-empty seed. Leave as is |
| low | Type safety | `data/mock.ts:34`, `features/Audit.tsx:4`, `as const` usages | Casts | Justified (seeded RNG index is in range; literal narrowing). Leave as is |
| medium | Mobile | `components/app/Layout.tsx:55` | Mobile navigation is a `<select>` | Bottom tab bar (see 3A) |
| medium | Mobile | `components/app/kit.tsx:22,57,62,67` | Small buttons `h-8` (32px); inputs `text-sm` (14px), which triggers iOS zoom | 44px targets on mobile; `text-base md:text-sm` |
| medium | Mobile | `kit.tsx:106` (Table), `features/Contacts.tsx` | Table scrolls sideways on phones | Stacked cards below 768px |
| low | Head | `routes/__root.tsx:86` | Viewport has no `viewport-fit=cover`; no theme-color or manifest | Add in 3A |
| low | Head | leaf routes | Per-route titles and descriptions missing | Add `head()` to each route |
| info | Build | — | The route tree matches the 10 files in `src/routes/`. Everything renders inside `ClientOnly`, so there's no SSR dependency. No secrets found in client code (`VITE_DATA_MODE` only) | — |

## 2. Test-script status (from reading the code)

| # | Line | Status | Reason |
|---|---|---|---|
| 1 | Command Center standing requests | PASS | `fresh()` seeds `analystScan` for each org |
| 2 | Goal → segment + draft | PASS | `planFromGoal` via the `goal` action |
| 3 | Segment → campaign → activation, note required | PASS | `followUps` chain. `canApprove` blocks high-risk requests with a failed check |
| 4 | Request changes → rev 2 | PASS | `changes` → `revise` → `intake` |
| 5 | Deny needs a reason | PASS | The `deny` action requires `note` (the UI enforces it) |
| 6 | Appears in Campaigns and Emails | PASS | `apply` sets active / scheduled |
| 7 | Contacts search + timeline | AT RISK | Works, but the table overflows on mobile |
| 8 | Plain-English segment → queue | PASS | `propose` action |
| 9 | Forms embed | PASS | `data-testid="embed-code"` |
| 10 | Audit log | PASS | `log()` on every event |
| 11 | Low risk auto-approves, high never | PASS | `intake` hard-codes `r.risk !== "high"` |
| 12 | Tenant isolation | PASS | State keyed by `orgId` via `put()`. AT RISK only because stored state isn't validated on load |
| 13 | Mobile + dark, no horizontal scroll | AT RISK | Contacts table; the embed `pre` is contained |
| 14 | No console errors | PASS (unverified live) | Verify in the browser during batch 1 |

Non-negotiables confirmed: high risk is never auto-approved; Guardian blocks failed high-risk requests; deny needs a reason; everything is audited; workspaces are separate.

## 3. Code-intake protocol (Knowledge text)

```text
Conductor code-intake protocol
Layers:
- src/core/: pure TS domain logic (types, rules, reducer, agents, adapters, tokens).
  No React, DOM, TanStack, window, or localStorage. Shared with the Expo app.
- src/platform/web/: web implementations of core interfaces (storage, clipboard, network).
- src/components/app/: app UI. src/components/ui/ stays stock shadcn.
- src/features/: page bodies. src/routes/: thin file routes (component + head only).
Platform services: declare the interface in src/core/, implement it per platform. Core never imports platform code.
Incoming code (Claude, contractor, Lovable):
- tsc 0 errors under the strict tsconfig; no new `any`, and no `!` or `as` without a comment explaining why.
- Never edit src/routeTree.gen.ts by hand; let it regenerate.
- Never overwrite server.ts, start.ts, router.tsx, src/lib/error-*.
- Every new feature adds a test-script line to OSA_SPEC.md.
- Approval gate is untouchable: email.send and campaign.activate always need a human.
- Data access only via the MauticAdapter; no credentials in any client.
Change discipline: no redesigns, renames, or dependency swaps unless asked.
Batch related fixes. Keep OSA_SPEC.md current.
```

## 4. Mobile web plan

1. **Bottom tab bar**: new `components/app/MobileTabs.tsx` with Command Center (pending badge), Contacts, Campaigns, Dashboard, and More (a sheet listing Agents, Segments, Emails, Forms, Audit, Policy). `Layout.tsx`: remove the `<select>` and add bottom padding. Accept: tabs show below 768px; the sidebar stays on desktop.
2. **Touch and zoom** (`kit.tsx`): buttons `min-h-11` below md; Input, Textarea and Select `text-base md:text-sm`. Accept: no tap target under 44px; no zoom on focus in iOS.
3. **Sticky action bar** (`RequestCard.tsx`): an expanded pending card on mobile shows Approve / Request changes / Deny in a fixed bottom bar above the tabs.
4. **Tables → cards** (`kit.tsx` Table, `Contacts.tsx`): card list below md. Contact drawer goes full-screen with a close button.
5. **Safe areas** (`__root.tsx`, `styles.css`): `viewport-fit=cover`, and `env(safe-area-inset-*)` on the header, tabs and action bar.
6. **PWA**: `public/manifest.webmanifest`, 192/512/maskable icons, apple-touch-icon, theme-color meta, and an offline fallback screen.
7. **A11y and motion**: `motion-reduce:` variants, visible focus rings, aria-labels on icon-only buttons, AA contrast checked in both themes.

## 5. Native handoff plan

**File moves** (imports updated via `@/core/...`):

| From | To |
|---|---|
| `lib/types.ts` | `core/types.ts` |
| `lib/segments.ts` | `core/segments.ts` |
| `agents/team.ts`, `agents/compliance.ts` | `core/agents/` |
| `data/mock.ts` | `core/mock.ts` |
| reducer, Action, `apply`, `intake`, `canApprove`, `fresh`, policy (from `store/app.tsx`) | `core/state.ts` (pure) |
| `MauticAdapter` interface (from `lib/mautic.ts`) | `core/adapter.ts` |
| `uid` (from `lib/utils.ts`) | `core/id.ts` |

`store/app.tsx` becomes a thin React provider. `lib/mautic.ts` keeps the Mock/Live implementations.

**Storage**: `core/storage.ts` defines the `KeyValueStore` interface. `platform/web/storage.ts` wraps localStorage in try/catch. The provider hydrates asynchronously and shows the loading state until then.

**Tokens**: `core/tokens.ts` holds light and dark color, radius and spacing values. CSS stays the source of truth, and a vitest check parses `styles.css` and fails if the two differ.

**Route map**

| Web | Expo Router | Type |
|---|---|---|
| `/` | `app/(tabs)/index.tsx` | tab |
| `/contacts` | `app/(tabs)/contacts.tsx` (+ `contacts/[id]`) | tab + stack |
| `/campaigns` | `app/(tabs)/campaigns.tsx` | tab |
| `/dashboard` | `app/(tabs)/dashboard.tsx` | tab |
| `/agents`, `/segments`, `/emails`, `/forms`, `/audit`, `/settings` | `app/(tabs)/more/*` | stack under More |

**Network contract**: `GET/POST /api/mautic/:orgId/{contacts,segments,emails,forms,campaigns}` through the proxy. Native sends `Authorization: Bearer <user session token>`. Web env: `VITE_DATA_MODE`. Native env: `EXPO_PUBLIC_API_BASE`, `EXPO_PUBLIC_DATA_MODE`. Proxy only: `MAUTIC_BASE_URL`, `MAUTIC_CLIENT_ID`, `MAUTIC_CLIENT_SECRET`.

**Must not reach native**: the `dangerouslySetInnerHTML` preview (native uses a WebView with the sanitized HTML), `backdrop-blur` and Tailwind classes (native uses StyleSheet with tokens), `navigator.clipboard` (native uses expo-clipboard behind a Clipboard interface), `document.documentElement` dark toggle (native uses Appearance/useColorScheme), and the `<select>` elements (native uses a picker or action sheet).

## 6. Build batches

1. **Safety and correctness** (S): sanitize previews, validate stored state, remove the two risky casts, add per-route head.
2. **Mobile web** (M): steps 4.1–4.7.
3. **Core extraction** (L): file moves, pure reducer, storage adapter with async hydration, tokens plus sync test. Re-run the 14 test-script lines afterwards.

## 7. Open questions

- Batch 2: the PWA icons need a logo. Should I generate a simple "C" mark from the current primary color, or will you supply one?

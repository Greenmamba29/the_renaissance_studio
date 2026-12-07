# OSA Plan Super Prompt — Lovable Plan Mode

**What this is:** the follow-up message OPEN SOURCE ACTIONS sends to Lovable in **plan mode** (`send_message` with `plan_mode: true`) after code has been pushed through GitHub. It does three jobs in one message, and one credit charge:

1. **Recheck** the pushed work against `OSA_SPEC.md` and report what's wrong.
2. **Set the code-intake protocol**, so any future code (from Claude, a contractor, or Lovable itself) lands in Lovable's TypeScript-first structure the same way every time.
3. **Plan mobile readiness**: a fully usable mobile web app now, and a clean handoff to a native Expo app (built and submitted to the App Store by the next skill).

**Credit rules:**
- Plan mode writes no code, so the output is a plan to approve. Send it only after the user says to.
- Log the `cost_credits` the call returns.
- Approving the plan (the build step) is a separate message with a separate cost.

**How to use:** fill in the `{{…}}` fields (a Conductor-filled copy is at the bottom), then send the text between the `PROMPT START` / `PROMPT END` markers as one message.

---

<!-- PROMPT START -->

You are reviewing **{{PROJECT_NAME}}**, a project whose code was written outside Lovable and pushed through GitHub. **This is plan mode: do not edit any files.** Read the repository, then reply with the plan described under "Output format". Be specific: cite file paths and line-level issues, not generalities.

Read these first: `OSA_SPEC.md` (scope, rules, test script), `AGENTS.md`, `src/routes/__root.tsx`, `src/styles.css`, and everything under `{{APP_DIRS}}`.

## Part 1 — Recheck the work

Audit the codebase against `OSA_SPEC.md` and report findings in four groups:

1. **Build and runtime:** anything that fails or warns in Lovable's environment, including SSR or hydration issues, imports that don't resolve, and a route tree that doesn't match the files in `src/routes/`. The app deliberately renders inside `<ClientOnly>`; check that nothing else assumes server rendering.
2. **Spec conformance:** walk every line of the test script in `OSA_SPEC.md` by reading the code, and mark each PASS, AT RISK, or FAIL with a reason. Confirm the non-negotiables:
   - {{NON_NEGOTIABLES}}
3. **Type safety:** the tsconfig is strict (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`). Flag any `as` casts, non-null assertions (`!`) or `any` that hide a real bug. Leave the justified ones alone and say why they're justified.
4. **Security and data:** secrets or API keys in client code, `dangerouslySetInnerHTML` without sanitizing, and anything that would leak one tenant's data into another's.

## Part 2 — Code-intake protocol (becomes Project Knowledge)

Draft a short, enforceable protocol, under 350 words, that I will save as this project's Knowledge so every future change follows it. It must cover:

- **Layers and where code goes:**
  - `src/core/`: pure TypeScript domain logic (types, business rules, state reducer, data adapters). **No React, no DOM, no TanStack, no `window` or `localStorage`.** This layer will be shared with a native mobile app.
  - `src/components/app/`: app UI. `src/components/ui/` stays stock shadcn.
  - `src/features/`: page bodies.
  - `src/routes/`: thin file routes only.
- **Platform services go behind interfaces** declared in `src/core/` and implemented per platform (storage, clipboard, navigation, network). The web implementations live in `src/platform/web/`.
- **Rules for code arriving from outside Lovable:** it must pass `tsc --noEmit` with 0 errors, `src/routeTree.gen.ts` must be regenerated, and nothing may overwrite `server.ts`, `start.ts`, `router.tsx` or `src/lib/error-*`. Add a test-script line for every new feature in `OSA_SPEC.md`.
- **Change discipline:** no redesigns, renames or dependency swaps unless asked. Batch fixes. Keep `OSA_SPEC.md` current.

## Part 3 — Mobile readiness plan

### 3A. Mobile web, fully usable at 375–430px wide

Give a file-by-file plan, with acceptance criteria, for:

- **Navigation:** replace any dropdown or hamburger-only navigation with a bottom tab bar for the {{MOBILE_TABS}} primary destinations plus "More". Show the pending-approval count as a badge on its tab. Desktop keeps the sidebar.
- **Touch:** every tap target at least 44×44px (check small button sizes). Primary actions sit within thumb reach. On mobile, show {{PRIMARY_ACTIONS}} in a sticky bottom action bar when a card is expanded.
- **iOS input zoom:** all inputs, selects and textareas at 16px font size or larger on mobile.
- **Layouts:** tables become stacked card lists below 768px. Drawers and modals go full-screen with a visible close control. No horizontal page scroll.
- **Safe areas:** `viewport-fit=cover`, and `env(safe-area-inset-*)` padding on the header, bottom tab bar and action bar.
- **Installable PWA:** web manifest (name, short_name, theme and background colors from the design tokens, 192/512/maskable icons), apple-touch-icon, `theme-color` meta, and an offline fallback screen.
- **Motion and accessibility:** honor `prefers-reduced-motion`, keep visible focus states, set ARIA labels on icon-only buttons, and keep color contrast at WCAG AA in both themes.

### 3B. Native handoff contract (Expo)

A separate Expo app (Expo Router, TypeScript) will reuse `src/core/`. Plan the refactor that makes that possible, without breaking the web app:

1. **Extract** into `src/core/`: {{CORE_MODULES}}.
   - Split the state reducer and its actions from the React provider. The reducer must be a pure function of (state, action).
   - List every file move and every import path that changes.
2. **Storage adapter:** define `interface KeyValueStore { get(k): Promise<string|null>; set(k, v): Promise<void>; remove(k): Promise<void> }` in `src/core/`. The web version wraps `localStorage` with try/catch. The native version will wrap `@react-native-async-storage/async-storage`. The provider hydrates asynchronously.
3. **Design tokens:** export the color, radius and spacing tokens from `src/styles.css` as `src/core/tokens.ts` (plain values for light and dark), so native styles use the same palette. CSS remains the source of truth, and the plan must say how the two stay in sync.
4. **Route map:** a table of every web route, its Expo Router equivalent (`app/(tabs)/…`), and which screens are tabs or stacks.
5. **Network contract:** all backend calls go through the adapter in `{{DATA_ADAPTER}}` to a server-side proxy. Document the endpoints, the auth header the native app will send, and which environment variables each platform needs. No secrets in either client.
6. **Things native must not inherit:** `dangerouslySetInnerHTML` previews (native needs a WebView or rendered text), CSS-only effects, and any browser-only API. List each one with the native replacement.

## Part 4: Admin modules (plan only)

Read `docs/modules/RELEASE_CENTER.md` and `docs/modules/VOICE_AGENT.md`. For each module:
- **Placement:** where it sits in navigation. It's admin-only, so gate it behind a role check that can become real auth later.
- **Approval engine:** how its new request kinds (`release.*`, `call.place`) extend the existing engine without special cases.
- **Design fit:** which existing components it reuses.
- **Data:** the data contract it reads (`release/status.json`, and the voice host's `/calls` API through the proxy).

Both modules must work on mobile web and move cleanly to the Expo app.

## Output format

Reply with exactly these sections:

1. **Findings:** a table with columns severity (blocker / high / medium / low), area, file:line, issue, fix.
2. **Test-script status:** one row per line of the test script (PASS / AT RISK / FAIL, with the reason).
3. **Code-intake protocol:** the final Knowledge text, ready to paste.
4. **Mobile web plan:** ordered steps with files touched and acceptance criteria.
5. **Native handoff plan:** ordered steps, the file-move list, the route map table, and the network contract.
5b. **Admin modules plan:** Release Center and Voice Agent, following Part 4.
6. **Build batches:** group all of the above into at most three implementation batches, ordered by risk, each doable in one agent run. Estimate the relative size of each batch.
7. **Open questions:** only the ones that block a batch.

Do not start implementing. I'll approve batches one at a time.

<!-- PROMPT END -->

---

## Fill-in table (copy, fill, keep in the project's own docs/lovable/PLAN_SUPER_PROMPT.md)

| Field | Value |
|---|---|
| `{{PROJECT_NAME}}` | |
| `{{APP_DIRS}}` | `src/core/`, `src/components/app/`, `src/features/`, `src/store/`, `src/lib/` |
| `{{NON_NEGOTIABLES}}` | High-risk kinds never auto-approve and need a note; failed Guardian checks lock Approve; deny and request-changes need a reason; everything is audited; workspaces never share data. |
| `{{MOBILE_TABS}}` | |
| `{{PRIMARY_ACTIONS}}` | Approve / Request changes / Deny |
| `{{CORE_MODULES}}` | Already extracted when built with the kit: `src/core/` |
| `{{DATA_ADAPTER}}` | |

Worked examples: Conductor (`docs/lovable/PLAN_SUPER_PROMPT.md` in this repo) and Keel. Don't paste another project's
"known issues" into a new project's prompt.

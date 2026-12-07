---
name: lovable-admin-plane
description: Build an enterprise-grade admin and governance control plane on Lovable Cloud that governs apps running elsewhere. Use when an OSA product needs tenants, SSO, roles, approvals, audit, policy, data-rights requests, billing gates or compliance evidence. Not for end-user features, engines or user content, which never run on Lovable.
---

# Lovable Admin Plane

## The rule
Lovable Cloud runs **only the admin plane**: the place where people configure, approve, audit and govern. End-user apps (students, callers, customers) and engines (Dograh, career-ops sandboxes, Chatwoot, Mautic and the rest) run on their own hosts. The admin plane governs them through a signed contract. It never holds their users' content.

Why this split:
- Lovable Cloud backend functions are Supabase edge functions: 256 MB, about 2 s of CPU per request, at most 400 s wall clock, no containers, no long-lived processes.
- Engines need containers, WebSockets, audio streams or microVMs.
- Keeping user content (resumes, call audio, transcripts, messages) out of the admin plane shrinks the SOC 2 and HECVAT scope to one well-defined system.

If a feature needs end-user content, a long-running process or a container, it belongs in the app, not here. Say so and stop.

## What the admin plane owns
Build these as modules. Each is a table set plus a `src/core` module plus admin screens.

1. **App registry.** Each governed app has an id, owner, environment, base URL, version, upstream engine with pinned version and license, health status, and the data categories it holds (from its manifest).
2. **Tenants.** Organizations (an institution, a business) with plan, region, contract dates, and the apps enabled for them. Every row carries `tenant_id`, and row-level security (RLS) enforces it.
3. **Identity and roles.**
   - Admin sign-in with MFA required.
   - SSO (SAML/OIDC) per tenant as a planned control. SCIM later.
   - Roles: platform owner, tenant admin, approver, auditor (read-only), support (time-boxed, approved access).
   - No shared accounts.
4. **Approvals (HIL).** Every write that changes an app's behavior goes through the kit's HIL engine (`src/core/hil.ts`, a verbatim copy of `osa-kit/core/hil.ts`). Examples: publishing a voice agent, starting an outbound campaign, changing a model provider, enabling a tenant. High-risk approvals always need a note. Never set request status anywhere else; the gate fails on it.
5. **Policy.** Per-tenant settings that apps pull and enforce:
   - model provider, or self-hosted only
   - retention days
   - data residency region
   - recording-consent mode by state
   - outbound calling allowed (TCPA)
   - feature flags

   Policies are versioned. A change creates an approval and an audit event.
6. **Consent ledgers.** Append-only records apps consult before acting (for example the TCPA outbound-call ledger). No deletes. Browser roles cannot write; only the gateway can.
7. **Data-rights requests.** Export, delete and correct requests are logged here, dispatched to the app holding the data, and tracked to completion with the app's signed receipt. The admin plane never stores the exported content.
8. **Audit log.** Append-only and hash-chained (each row stores the hash of the previous one). Covers every admin action, approval, policy change, support access and app event. Exportable as CSV/JSON and to a SIEM webhook. Retention is set per tenant.
9. **Billing gates.** Plans, seats, usage meters reported by apps, entitlements. Use the Tollgate engine (useautumn/autumn) through a gated server route. Every payment action is human-approved.
10. **Compliance evidence.**
    - Control register mapped to SOC 2 Trust Services Criteria and HECVAT sections, with status (In place / Planned + date), owner and evidence link.
    - Vendor register of subservice organizations and their reports.
    - Incident register.
    - Access reviews.
11. **Health and status.** Apps push heartbeats; the plane shows uptime, version drift against the pinned upstream, and the last gate result.

## The contract between plane and apps
- **App manifest.** Each app ships `osa.app.json`: id, data categories held, policies it enforces, events it emits, data-rights operations it supports. Register by uploading it.
- **Pull, don't push secrets.** Apps fetch their tenant policy from `GET /policy/:app/:tenant` with a per-app signing key. Apps cache the policy and fail closed if it is stale beyond its TTL.
- **Signed events.** Apps send audit, usage, heartbeat and data-rights receipts to one ingest edge function, signed with HMAC-SHA256 over the body plus a timestamp. Reject anything more than 5 minutes old or replayed. Keep the function I/O-only to stay inside edge limits.
- **Commands.** Approved actions reach apps as signed webhooks with an idempotency key. The app acknowledges with a signed receipt, and the plane records the outcome.
- **Secrets.** Store only secret names and rotation dates. Values live in Lovable Cloud secrets (server-side) or the app host's secret store, never in the browser or a table.
- **No user content.** Ingest rejects payloads containing fields the manifest doesn't declare. Add a test that posts a resume or transcript field and expects a 422.

## Build steps (OSA pipeline)
1. **Credit check.** Creating the project spends credits, so it needs the owner's yes. Create one empty shell in the workspace (TanStack template, Lovable Cloud on, region set before enabling and never changed). Build Claude-side; budget 0–1 messages.
2. **Install the kit** (`osa-kit/install.sh`). Copy `hil.ts` verbatim. Put platform-free logic in `src/core` (policy evaluation, signature verification, hash chain, manifest validation), each with core tests.
3. **Schema with RLS on every table.**
   - Use `tenant_id` scoping plus role checks in policies.
   - Audit, consent and ledger tables get insert-only policies and no delete grants.
   - Verify with a SQL query that the browser role can't update or delete them.
4. **Edge functions:** `policy` (read), `ingest` (signed events), `command-dispatch` (approved actions out), `data-rights`. Each is idempotent, I/O-bound and short.
5. **Screens:** Overview, Apps, Tenants, People & Roles, Approvals, Policies, Consent, Data Requests, Audit, Billing, Compliance, Status. Use the frontend-design skill for a distinctive enterprise look; WCAG AA through the kit's contrast and axe checks.
6. **Gate** (`npm run osa:gate`), then push, sync, and click-test the preview. Every defect becomes a kit rule or test.

## Enterprise acceptance checklist
- [ ] MFA enforced for all admins; SSO configurable per tenant.
- [ ] RLS on every table; tenant isolation test (tenant A can't read tenant B).
- [ ] Audit log append-only and hash-chained; verify-chain test; export works.
- [ ] Every behavior-changing write passes through HIL with an approver different from the requester.
- [ ] Signed ingest rejects bad signatures, stale timestamps, replays and undeclared fields.
- [ ] No end-user content stored anywhere (schema review plus ingest test).
- [ ] Secrets are referenced by name only; gitleaks clean.
- [ ] Data-rights requests round-trip with signed receipts.
- [ ] Policies are versioned and fail closed in apps when stale.
- [ ] Control register exported for the HECVAT and SOC 2 readiness.
- [ ] Gate GREEN; axe 0 violations; contrast AA in both themes.
- [ ] Separation of duties is enforced in the reducer and on the server (the HIL engine doesn't know the requester).
- [ ] Replay protection keys on the message id; a retried command is a new message with the same command id.
- [ ] The governed app's contract copy has a drift test, and it runs in that app's own test suite.

## Reference build
Careerplacego (2026-10-10): `src/core/contract/plane.ts` (= `osa-kit/core/plane.ts`), `src/core/admin/*`,
`supabase/migrations/*_admin_plane.sql` with a PGlite test of RLS, MFA and the append-only chain, and
`student/` as the governed Vercel app. Kit rules learned there are in `osa-kit/README.md` ("Admin plane +
governed apps").

## Applying it to an existing app built fully on Lovable
Split it.
- **Stays on Lovable:** admin, counselor and operator configuration screens, approvals, audit, policy and the tenant settings.
- **Moves to the app's host:** end-user UI, gateways to engines, anything touching user content. Point the moved app at the plane through the contract above.

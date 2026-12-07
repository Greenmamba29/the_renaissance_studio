# OSA_SPEC — The Renaissance (Open Source 2.0)

Built by the OPEN SOURCE ACTIONS pipeline. **Any agent (Lovable's included): read this before changing anything.**

## What this is
The Renaissance is a live wholesale floor. Sellers run live shows (from the floor's own stage, a Zoom call or OBS)
and can restream them to YouTube, Twitch, Facebook, Kick and any RTMP platform. A sourcing agent listens to the room,
turns a buyer's ask ("2,000 stainless bottles under $3.20") into factory options and a price to beat, and drafts a
tiered quote. A deal desk answers live offers against the seller's private floor price. Nothing binding (a quote, an
accepted offer, a public restream) happens without a human approving it with a note. First customers: wholesalers
and creators who wholesale; then small businesses. North star: share of calls that end in a priced quote or an order.

- Sources it builds on: LiveKit (Apache-2.0) for rooms, Ingress and Egress; Mercur on Medusa v2 (MIT) for
  marketplace orders and payouts (next); the Accio sourcing agent through the OSA Build Studio bridge.
- Tier C for the engines (LiveKit Cloud, Medusa Cloud run on their own hosts); this app is the frontend plus thin
  server routes. Everything runs in demo mode until the owner adds the keys.
- Stack: Lovable default — TanStack Start (file routes in `src/routes/`), React 19, TypeScript (strict), Tailwind v4
  (`src/styles.css`). Shared logic in `src/core/` (pure TS, also used by an Expo app later). React binding in
  `src/store/`. UI in `src/components/app/`, pages in `src/features/`. Stock shadcn in `src/components/ui/`.
- Hosting: Netlify (`netlify.toml` sets `NITRO_PRESET=netlify`). Lovable's own preview still builds for Cloudflare.

## Rules for any agent
1. Do not redesign or restructure. The code is built and click-tested (19 checks).
2. Never weaken the approval gate: `quote.send`, `offer.accept` and `stream.restream` are human-gated and high risk:
   always a human, always a note, failed Guardian checks lock Approve.
3. Secrets live only in server env: `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `LIVE_OPERATOR_TOKEN`.
   Full stream keys never enter saved browser state (only a 4-character hint).
4. Server calls to LiveKit go through `src/lib/livekit.server.ts` and `/api/live/*` only.
5. Every new feature adds a line to the test script below and a check in `tests/e2e_click_test.py`.

## Keep / Silence / Build
| | Scope |
|---|---|
| Keep | Live rooms (LiveKit), RTMP/WHIP ingress, RTMP egress multistream; marketplace orders (Mercur, next) |
| Silence | Consumer auctions, tipping, giveaways, generic social feed |
| Build | Sourcing agent + price-to-beat cards, tiered quotes, deal desk vs private floor, HIL Command Center, Go Live (Zoom/OBS in, restream out), multi-tenant workspaces, audit log, 3-step onboarding |

## Agent team
| Agent | Proposes | Risk |
|---|---|---|
| Sourcing agent | Post factory options to the room (`card.post`) | low (auto when policy allows; needs AI disclosure) |
| Deal desk | Send a quote (`quote.send`); accept an offer (`offer.accept`); counter at the floor (`offer.counter`) | high / high / medium |
| Producer | Restream a show to outside platforms (`stream.restream`) | high, human-gated |
| Guardian | Checks every request (AI disclosure, MOQ, tiers, margin vs factory price, floor, stock, feed arriving, public RTMP hosts, stream keys) | — |

## Test script (action → expected)
| # | Action | Expected |
|---|---|---|
| 1 | Three-step onboarding | Lands on the floor: "Welcome back, <first name>" |
| 2 | Open the live show | Stage, LIVE badge and "Now selling" lot |
| 3 | Tap "Need 2,000 stainless bottles under $3.20" | Sourcing card, price to beat $2.48 |
| 4 | Approve the drafted quote without a note, then with one | Blocked, then sent (Q-1003 Sent) |
| 5 | Offer below the floor | Counter proposal at the floor, never an accept |
| 6 | Deny without a reason, then with one | Blocked, then listed in History |
| 7 | Quotes: filter, buyer accepts, request sample | Statuses update |
| 8 | Studio: bad lot, good lot, schedule a show | Rejected, added, listed under Coming up |
| 9 | Connections | Five services with status |
| 10 | Switch workspace | The other workspace sees none of the first one's cards |
| 11 | Activity | Proposals, Guardian checks and decisions logged |
| 12 | Reset demo | Data back to seed, profile kept |
| 13 | Go Live: pick Zoom, add Twitch (private URL refused), restream to YouTube + Twitch | Approve locked until the feed arrives; note required; "Also on YouTube and Twitch"; Stop one leaves Twitch |

Standard lines every OSA app carries (the harness in `tests/e2e_click_test.py` implements them):
- M1 Phone width 390px: no horizontal scroll on any route.
- M2 Bottom tabs visible below 768px; sidebar hidden. Desktop: the reverse.
- M3 Every visible button/link/input at least 44px tall on mobile; inputs at least 16px font.
- M4 Manifest, icons and offline page are served; theme-color and viewport-fit=cover present.
- M5 Dark mode toggles and persists; `check:contrast` has 0 failures in both themes.
- M6 No console errors on any route.

## Going live for real (owner steps)
1. LiveKit Cloud project → set `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` as Netlify env vars.
2. Set `LIVE_OPERATOR_TOKEN` (32+ random characters) until sign-in lands; `/api/live/*` writes refuse without it.
3. Next build step: a server-side stream-key vault (Neon) so restream keys live on the server, plus sign-in.
4. Zoom hosts: enable "Custom live streaming service" in Zoom web settings (Meeting → Allow livestreaming).

## Credit ledger
| Step | Planned | Spent |
|---|---|---|
| Lovable | none: this app is not handed to Lovable | 0 |

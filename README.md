# The Renaissance Studio

A studio where suppliers and buyers order new and existing goods for their business, live.

The Renaissance is a live wholesale floor. Sellers run live shows from the floor's own stage, a Zoom call or OBS, and
can restream them to YouTube, Twitch, Facebook, Kick and any RTMP platform. A sourcing agent listens to the room,
turns a buyer's ask into factory options and a price to beat, and drafts a tiered quote. A deal desk answers live
offers against the seller's private floor price. Nothing binding (a quote, an accepted offer, a public restream)
happens without a human approving it with a note.

## Run it

```bash
npm install
npm run dev          # http://localhost:5173, demo data, no keys needed
npm run test:core    # logic tests
npm run osa:check    # the full gate
python3 tests/e2e_click_test.py http://127.0.0.1:5173   # click-through test (Playwright)
```

## Deploy

Netlify builds from `netlify.toml` (`NITRO_PRESET=netlify`). Live streaming stays in demo mode until these are set as
Netlify environment variables: `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `LIVE_OPERATOR_TOKEN`.

See `OSA_SPEC.md` for scope, the agent team, the test script and the rules for anyone changing this code.

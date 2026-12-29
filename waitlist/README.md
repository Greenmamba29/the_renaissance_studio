# The Renaissance waitlist page

A standalone page, separate from the studio app in the repository root.

- `npm install`, then `npm run dev` or `npm run build` (output in `dist/`).
- The sign-up functions (`/api/join`, `/api/status`) live on the Netlify site
  `the-renaissance-waitlist`; their source is not in this repository. `vercel.json` forwards
  `/api/*` there, so every sign-up, previews included, lands on the real list.
- The main address is https://renaissance-waitlist.vercel.app, built from `main`.
- Do not deploy over that Netlify site: replacing it would remove the sign-up functions.
- Copy rule: say "we're building it" until the live rooms and the sourcing agent work.

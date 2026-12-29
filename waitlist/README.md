# The Renaissance waitlist page

A standalone page, separate from the studio app in the repository root.

- `npm install`, then `npm run dev` or `npm run build` (output in `dist/`).
- The sign-up functions (`/api/join`, `/api/status`) live on the Netlify site
  `the-renaissance-waitlist`; their source is not in this repository. `vercel.json` forwards
  `/api/*` there, so a sign-up made on a Vercel preview lands on the real list.
- To go live on that Netlify site, keep its functions: deploying only `dist/` would remove them.
- Copy rule: say "we're building it" until the live rooms and the sourcing agent work.

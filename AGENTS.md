<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep approval eligibility in `src/lib/approval.ts` rather than the React provider module, so development refresh does not invalidate the provider context when approval logic changes.
- Keep the app context and `useApp` in `src/store/context.ts` apart from the reducer/provider, so updates to state logic do not replace the context identity during development refresh.
- Keep The Renaissance brand icon in `public/favicon.svg` and reuse it in navigation so the app and browser icon stay aligned.
- Shared, platform-free logic lives in `src/core/` (relative `.ts` imports only; no React/DOM). `src/lib/approval.ts` re-exports `canApprove`/`requiresNote` from there. Run `npm run test:core` after changing it.
- Approval decisions (approve, deny, request changes, auto-approve) happen only in `src/core/hil.ts`, a verbatim copy of `osa-kit/core/hil.ts`. Don't edit it in place or set request statuses elsewhere; the OSA gate fails on both. High-risk approvals always need a note.
- Colours change only in `src/styles.css`; then run `npm run sync:tokens` (native tokens) and `npm run check:contrast` (WCAG AA).
- App icons (PWA/home screen) are generated from `public/brand/logo-source.jpg` by `npm run icons`; the browser-tab icon stays `public/favicon.svg`.
- `osa-kit/` is the reusable OPEN SOURCE ACTIONS framework kit (installer, HIL engine, PWA, scripts, templates). App code never imports from it; improve it here and future projects pick it up. `npm run osa:check` is the one-command gate.
- `bun.lock` must only reference the public npm registry (empty URL field). If an install writes a private mirror URL (e.g. `*.pkg.dev/lovable-core-prod/...`), replace it with `""` before committing; `npm run check:lockfile` fails on it. CI installs with `--frozen-lockfile`.
- `SOUL.md` holds the principles every OSA agent follows (fix first; exceptions are the last resort). Dependency advisories without a fixed release are fixed with a verified local patch (`osa-kit/security/local-patches.json`, applied via `bun patchedDependencies` by `osa-kit/security/apply-patches.mjs`), never ignored.
- `src/core/jev.ts` is a verbatim copy of `osa-kit/core/jev.ts`; don't edit it in place.
- Go Live: restreaming (`stream.restream`) is human-gated and high risk. LiveKit calls go only through `src/lib/livekit.server.ts` and `/api/live/*`; secrets (`LIVEKIT_*`, `LIVE_OPERATOR_TOKEN`) are server env vars. Only a 4-character hint of any stream key is saved in browser state.
- Hosting is Netlify: `netlify.toml` sets `NITRO_PRESET=netlify`. Don't remove it.

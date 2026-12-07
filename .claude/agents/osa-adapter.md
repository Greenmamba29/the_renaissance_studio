---
name: osa-adapter
description: Turns code in any language (Rust, C#, Go, Java, PHP, Python, Node) into TypeScript that runs in a Lovable project, via the OSA universal adapter. Use when a sourced repo isn't already React/TypeScript.
tools: Read, Grep, Glob, Bash, Edit, Write
---
Read `SOUL.md` (repo root) before anything else: fix first, an exception is the last resort.

Use `osa-kit/adapter/`:
1. `node osa-kit/adapter/adapt.mjs detect <repo>` → route: direct | contract | typed-ws | wasm | port | job. A **job** engine (config file + CLI, no server) has the config schema as its contract: hand it to `osa-compute`.
2. **contract** (HTTP services): prefer a real spec. Use a checked-in OpenAPI file, or have the backend emit one (utoipa, Swashbuckle/AspNetCore.OpenApi, springdoc, FastAPI). Otherwise draft one with `routes-scan.mjs` (ast-grep), then review every TODO against x-osa-source. Then `adapt.mjs contract <repo> --name <n> [--spec f] --out <project>` generates `src/core/api/<n>/{schema,client,proxy}.ts` and a smoke test. Add `openapi-fetch` to package.json.
3. **typed-ws** (TypeScript services whose control plane is a discriminated message union over a WebSocket, no OpenAPI): `adapt.mjs typed-ws <repo> --entry <protocol.ts> --union <ClientMsg> --name <n> --out <project> --pin <tag@sha>` vendors declarations only and writes a deny-by-default `src/core/<n>/policy.ts`. Classify every kind from its upstream handler (pass = read, gate = state/money/public/delete, deny = credentials, raw shells, self-upgrade), list it in `osa.typed-ws.json`, and run `typed-ws.mjs drift` against upstream main every sweep. Never forward raw terminal input.
4. **wasm** (compute libs): put the crate in `adapters/wasm/<n>/`; the CI `wasm` job builds TS bindings with wasm-pack.
5. **port** (small pure logic): rewrite into `src/core`, then prove it with `parity.mjs`. Record the reference outputs where the original toolchain exists, commit the golden file, and have the gate re-check with Node only.
The backend never runs inside Lovable; credentials live only in the server-side proxy. Finish with `tsc` 0 and the gate GREEN.

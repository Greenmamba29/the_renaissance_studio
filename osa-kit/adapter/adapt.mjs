#!/usr/bin/env node
// OSA universal code adapter: any open-source backend (Rust, C#, Go, Java, PHP, Python, Node)
// -> typed TypeScript that drops into a Lovable project's src/core, testable in Lovable immediately.
//
// Lovable only runs TypeScript frontends. So the adapter never "translates" a Rust or C# backend
// into TypeScript. It picks one of three routes per component and produces TS on Lovable's side:
//   contract : backend keeps running on its own host; we generate typed TS client + mock from its
//              OpenAPI contract (real spec if the repo ships or can emit one, else ast-grep draft).
//   wasm     : pure compute library (Rust/Go/C) compiled to WebAssembly with generated TS bindings
//              (wasm-bindgen / wasm-pack). Runs inside the Lovable app. Built in CI.
//   port     : small pure logic Claude rewrites into src/core, proven equal by the parity harness.
//
// Usage:
//   node osa-kit/adapter/adapt.mjs detect <repo-dir>
//   node osa-kit/adapter/adapt.mjs typed-ws <repo-dir> --entry src/shared/protocol.ts --union ClientMsg --name <n> --out <project>   (see typed-ws.mjs)
//   node osa-kit/adapter/adapt.mjs contract <repo-dir> --name catalog [--spec path/to/openapi.json] [--out <lovable-project>] [--proxy all|reads|none] [--exclude-tags "Tag,/regex/"] [--exclude-paths "/path/prefix,re:regex"]
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join, relative, dirname, extname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const [cmd, repo, ...rest] = process.argv.slice(2);
const opt = (k) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : undefined; };
if (!cmd || !repo || !existsSync(repo)) { console.error("usage: adapt.mjs detect|contract <repo-dir> [...]"); process.exit(2); }

// ---------------------------------------------------------------- detect
const LANG = { ".rs": "rust", ".cs": "csharp", ".go": "go", ".java": "java", ".kt": "kotlin", ".php": "php", ".py": "python", ".rb": "ruby", ".ts": "typescript", ".tsx": "typescript", ".js": "javascript", ".c": "c", ".cpp": "cpp", ".swift": "swift" };
function walk(dir, out = [], depth = 0) {
  if (depth > 12) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (/^(\.git|node_modules|target|bin|obj|vendor|dist|build|\.venv|venv)$/.test(e.name)) continue;
    const p = join(dir, e.name);
    e.isDirectory() ? walk(p, out, depth + 1) : out.push(p);
  }
  return out;
}
function detect(root) {
  const files = walk(root);
  const loc = {};
  for (const f of files) { const l = LANG[extname(f)]; if (l && statSync(f).size < 1e6) loc[l] = (loc[l] ?? 0) + readFileSync(f, "utf8").split("\n").length; }
  const read = (f) => { try { return readFileSync(f, "utf8"); } catch { return ""; } };
  const manifests = files.filter((f) => /(^|\/)(Cargo\.toml|go\.mod|pom\.xml|build\.gradle(\.kts)?|composer\.json|pyproject\.toml|requirements\.txt|Gemfile|package\.json|[^/]+\.csproj)$/.test(f));
  const deps = manifests.map(read).join("\n");
  const specs = files.filter((f) => /\.(json|ya?ml)$/.test(f) && statSync(f).size < 5e6 && /^\s*[{]?\s*["']?(openapi|swagger)["']?\s*:/m.test(read(f).slice(0, 400)));
  const fw = [];
  const hasDep = (re) => re.test(deps);
  if (hasDep(/\baxum\b/)) fw.push("axum"); if (hasDep(/\bactix-web\b/)) fw.push("actix-web"); if (hasDep(/\brocket\b/)) fw.push("rocket"); if (hasDep(/\bwarp\b/)) fw.push("warp");
  if (hasDep(/Microsoft\.AspNetCore|Sdk="Microsoft\.NET\.Sdk\.Web"/)) fw.push("aspnetcore");
  if (hasDep(/gin-gonic\/gin/)) fw.push("gin"); if (hasDep(/labstack\/echo/)) fw.push("echo"); if (hasDep(/go-chi\/chi/)) fw.push("chi"); if (hasDep(/gofiber\/fiber/)) fw.push("fiber");
  if (hasDep(/spring-boot/)) fw.push("spring"); if (hasDep(/laravel\/framework/)) fw.push("laravel"); if (hasDep(/symfony\/(framework-bundle|http-kernel)/)) fw.push("symfony");
  if (hasDep(/\bfastapi\b/i)) fw.push("fastapi"); if (hasDep(/\bdjango\b/i)) fw.push("django"); if (hasDep(/\bflask\b/i)) fw.push("flask"); if (hasDep(/\brails\b/)) fw.push("rails");
  if (hasDep(/"@nestjs\/core"/)) fw.push("nestjs");
  else if (hasDep(/"(express|hono|fastify)"/)) fw.push("node-http");
  // Next.js serves its API from file-based route handlers (app/**/route.ts); routes-scan reads those.
  const nextRoutes = files.filter((f) => /(?:^|\/)(?:src\/)?app\/(?:.*\/)?route\.(?:ts|tsx|js|mjs)$/.test(relative(root, f))).length;
  if (hasDep(/"next"\s*:/) && nextRoutes) fw.push(`nextjs (${nextRoutes} route handlers)`);
  const emitters = [];
  if (hasDep(/\butoipa\b/)) emitters.push("utoipa (Rust: serves /api-docs/openapi.json)");
  if (hasDep(/Swashbuckle|Microsoft\.AspNetCore\.OpenApi/)) emitters.push("Swashbuckle / AspNetCore.OpenApi (C#: dotnet run, then /openapi/v1.json or /swagger/v1/swagger.json)");
  if (hasDep(/NSwag/)) emitters.push("NSwag (C#)");
  if (hasDep(/springdoc/)) emitters.push("springdoc (Java: /v3/api-docs)");
  if (hasDep(/\bfastapi\b/i)) emitters.push("FastAPI (Python: /openapi.json)");
  if (hasDep(/drf-spectacular|drf_yasg/)) emitters.push("drf-spectacular (Django)");
  if (hasDep(/nelmio\/api-doc-bundle|api-platform/)) emitters.push("Nelmio/API Platform (PHP)");
  if (hasDep(/"@nestjs\/swagger"/)) emitters.push("@nestjs/swagger (NestJS: SwaggerModule document; often checked in)");
  if (hasDep(/ts-rs|specta/)) emitters.push("ts-rs/specta (Rust types -> TS directly)");
  if (fw.some((f) => f.startsWith("nextjs"))) emitters.push("Next.js route handlers (no spec emitter: routes-scan drafts one from app/**/route.ts; hand-confirm bodies)");
  const isService = fw.length > 0 || files.some((f) => /(^|\/)Dockerfile(\.[\w.-]+)?$/.test(f));
  const crateLib = files.some((f) => f.endsWith("src/lib.rs")) && !files.some((f) => /src\/main\.rs$/.test(f));
  const total = Object.values(loc).reduce((a, b) => a + b, 0);
  const primary = Object.entries(loc).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "unknown";
  // A TypeScript service whose control plane is a typed message union over a WebSocket (Agent Office,
  // 2026-10-03: routed "contract" from its Dockerfile, but it has no OpenAPI and its HTTP routes are reads).
  const wsDep = /"(ws|socket\.io|uWebSockets\.js|@fastify\/websocket|isomorphic-ws)"\s*:/.test(deps);
  const wsUnions = ["typescript"].includes(primary) && wsDep
    ? files.filter((f) => /\.ts$/.test(f) && !/\.d\.ts$|\.test\.ts$/.test(f) && statSync(f).size < 2e5)
        .flatMap((f) => [...read(f).matchAll(/export\s+type\s+(\w*(?:Msg|Message|Event|Command)s?)\s*=\s*(?:\/\*\*?[\s\S]*?\*\/\s*)?\|/g)].map((m) => `${relative(root, f)}#${m[1]}`))
        .sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b)) // the composed union usually sits highest
    : [];
  // A checked-in spec that parses to operations is the contract, whatever else the repo streams over a
  // socket (Sim v0.9.12, 2026-10-03: 8 OpenAPI files / 301 ops, routed typed-ws on internal stream-event unions).
  const specOps = specs.reduce((n, f) => n + countOps(read(f)), 0);
  // A full-stack TypeScript web app whose Dockerfile only self-hosts it is not a backend to wrap (OpenSEO,
  // 2026-10-05: TanStack Start + Cloudflare, routed "contract" from deploy/docker/Dockerfile; it was a Tier A port).
  const tsWebApp = ["typescript", "javascript"].includes(primary) && !fw.length && !specOps && hasDep(/"@tanstack\/(react-)?start"\s*:|"vite"\s*:/);
  if (tsWebApp) fw.push(hasDep(/"@tanstack\/(react-)?start"\s*:/) ? "tanstack-start (web app)" : "vite (web app)");
  let route, reason;
  if (specOps > 0 && (isService || wsUnions.length)) { route = "contract"; reason = `HTTP service with ${specs.length} checked-in OpenAPI spec${specs.length > 1 ? "s" : ""} (${specOps} operations)${wsUnions.length ? `; its WebSocket unions (${wsUnions.slice(0, 2).join(", ")}) are internal streaming, not the control plane` : ""}: runs on its own host; Lovable gets a typed client + mock via the contract`; }
  else if (wsUnions.length) { route = "typed-ws"; reason = `TypeScript service with a typed WebSocket message union (${wsUnions.slice(0, 4).join(", ")}): vendor its declarations and classify every kind (typed-ws.mjs emit), no OpenAPI`; }
  else if (tsWebApp) { route = "direct"; reason = "TypeScript web app (its Dockerfile only self-hosts it): port its logic into the template (Tier A); the third-party APIs it calls become engines behind src/core/engines"; }
  else if (["typescript", "javascript"].includes(primary) && !isService) { route = "direct"; reason = "already TypeScript/JavaScript: port into the template (Tier A/B)"; }
  else if (isService) { route = "contract"; reason = `HTTP service (${fw.join(", ") || "Dockerfile"}): runs on its own host; Lovable gets a typed client + mock via the contract`; }
  else if (crateLib || ["rust", "go", "c", "cpp"].includes(primary)) { route = "wasm"; reason = "compute library without a server: compile to WebAssembly with TS bindings (CI), load in the Lovable app"; }
  else { route = total < 3000 ? "port" : "contract"; reason = total < 3000 ? "small pure logic: rewrite into src/core, prove with the parity harness" : "wrap behind an HTTP API, then use the contract route"; }
  // License gate (Immich: AGPL-3.0 TypeScript was routed "direct: port into the template"). Copyleft or
  // source-available code is never copied into the tenant app: it runs unmodified on its own host and the
  // app reaches it over HTTP. Adopting it at all is a human decision. Not legal advice.
  const license = licenseOf(root, manifests.map(read), files);
  if (license.copyleft && route !== "contract") {
    reason = `license gate: ${license.spdx} (${license.copyleft}); no code is copied into the app. Run it unmodified on its own host and use the contract route, after a human approves adopting it (was: ${route})`;
    route = "contract";
  } else if (license.copyleft) reason += `; license gate: ${license.spdx} (${license.copyleft}), human decision before adopting`;
  if (license.nested.length)
    reason += `; nested license${license.nested.length > 1 ? "s" : ""}: ${license.nested.slice(0, 3).map((n) => `${n.path} (${n.spdx})`).join(", ")}: keep ${license.nested.length > 1 ? "those directories" : "that directory"} out of what you copy or run, or get a human decision`;
  if (license.spdx === "BSD-3-Clause") reason += "; BSD-3-Clause: upstream names can't endorse or promote the product, so ship under our own name";
  // Trademark policy (career-ops, 2026-10-10: MIT code, but TRADEMARK.md reserves the name for products,
  // domains and app listings). The brief must pick a distinct product name before launch.
  const trademark = files.map((f) => relative(root, f)).filter((f) => /^(TRADEMARKS?|TRADEMARK[-_]POLICY|BRAND(ING)?)(\.(md|txt|rst))?$/i.test(f)).sort();
  if (trademark.length) reason += `; trademark policy: ${trademark.join(", ")}: name the product distinctly, describe lineage only as "based on"`;
  const docker = files.filter((f) => /(^|\/)(Dockerfile(\.[\w.-]+)?|(docker-)?compose(\.[\w.-]+)?\.ya?ml)$/.test(f)).map((f) => relative(root, f)).slice(0, 5);
  return { primary, loc, frameworks: fw, wsUnions, specEmitters: emitters, checkedInSpecs: specs.map((f) => relative(root, f)), docker, license, trademark, route, reason, files: files.length };
}

// Order matters: the AGPL and LGPL texts both contain "GENERAL PUBLIC LICENSE".
const LICENSES = [
  [/GNU AFFERO GENERAL PUBLIC LICENSE|\bAGPL(-3\.0)?\b|Affero General Public License/i, "AGPL-3.0", "network"],
  [/GNU LESSER GENERAL PUBLIC LICENSE|\bLGPL|Lesser General Public License/i, "LGPL", "weak"],
  [/GNU GENERAL PUBLIC LICENSE|\bGPL(-[23]\.0)?\b|^GNU General Public License/i, "GPL", "strong"],
  [/Mozilla Public License|\bMPL-2\.0\b/i, "MPL-2.0", "weak"],
  [/Elastic License|\bELv?2\b|Server Side Public License|\bSSPL\b|Business Source License|\bBUSL/i, "source-available", "source-available"],
  // Before the permissive entries: a commercial carve-out usually names the MIT license it is NOT under
  // (OpenShorts cloud/LICENSE, 2026-10-04: "NOT covered by the MIT License that applies to the rest").
  [/Commercial License|NOT covered by the (MIT|Apache)|proprietary licen[cs]e/i, "commercial", "proprietary"],
  [/Apache License|\bApache-2\.0\b/i, "Apache-2.0", null],
  [/^\s*MIT License|\bMIT\b|Permission is hereby granted, free of charge/i, "MIT", null],
  // BSD-3 before BSD-2: only BSD-3 carries the non-endorsement clause, which matters when naming a fork
  // (Dograh, 2026-10-10: its BSD-2-Clause was reported as a bare "BSD").
  [/BSD 3-Clause|\bBSD-3-Clause\b|Neither the name of/i, "BSD-3-Clause", null],
  [/BSD 2-Clause|\bBSD-2-Clause\b|Redistribution and use in source and binary forms/i, "BSD-2-Clause", null],
  [/\bISC\b/i, "ISC", null],
];
const classifyLicense = (text) => { for (const [re, spdx, copyleft] of LICENSES) if (re.test(text)) return { spdx, copyleft }; return null; };
function rootLicense(root, manifestTexts) {
  for (const f of ["LICENSE", "LICENSE.md", "LICENSE.txt", "COPYING", "LICENCE"]) {
    const p = join(root, f);
    if (existsSync(p)) { const c = classifyLicense(readFileSync(p, "utf8").slice(0, 4000)); if (c) return { ...c, source: f }; }
  }
  for (const t of manifestTexts) {
    const m = /"license"\s*:\s*"([^"]+)"|^license\s*=\s*(?:\{\s*text\s*=\s*)?"([^"]+)"/m.exec(t);
    const c = m ? classifyLicense(m[1] ?? m[2] ?? "") : null;
    if (c) return { ...c, source: "manifest" };
  }
  return { spdx: "unknown", copyleft: "unknown", source: null };
}
/** The root license, plus any license file deeper in the tree that isn't permissive (OpenShorts: MIT at the root,
 *  a commercial license on cloud/; detect said "MIT" and nothing else, 2026-10-04). */
function licenseOf(root, manifestTexts, files = []) {
  const top = rootLicense(root, manifestTexts);
  const nested = files
    .map((f) => relative(root, f))
    .filter((r) => r.includes("/") && /(^|\/)(LICEN[CS]E|COPYING)([.-][\w.-]+)?$/i.test(r))
    .map((r) => { let text = ""; try { text = readFileSync(join(root, r), "utf8").slice(0, 4000); } catch { /* unreadable */ } return { path: r, ...(classifyLicense(text) ?? { spdx: "unknown", copyleft: "unknown" }) }; })
    .filter((n) => n.copyleft !== null);
  return { ...top, nested };
}

// ---------------------------------------------------------------- contract -> TS
const METHODS = ["get", "post", "put", "patch", "delete"];
function parseSpec(text) { try { return text.trim().startsWith("{") ? JSON.parse(text) : null; } catch { return null; } }
const opKeys = (doc) => Object.entries(doc?.paths ?? {}).flatMap(([p, o]) => Object.keys(o).filter((m) => METHODS.includes(m)).map((m) => `${m} ${p}`));
/** Keep the specs (largest first) whose operations don't overlap ones already kept: parts of one API. */
function splitParts(ranked) {
  const taken = new Set(), parts = [];
  for (const r of ranked) {
    const keys = opKeys(r.doc);
    if (!keys.length || keys.some((k) => taken.has(k))) continue; // an alternate copy of operations we have
    keys.forEach((k) => taken.add(k)); parts.push(r);
  }
  return parts;
}
const DOC_KEYS = new Set(["example", "examples", "description", "summary", "title", "externalDocs"]);
/** A component with documentation-only keys removed, so parts compare by shape. */
function shapeOf(v, parent) {
  if (Array.isArray(v)) return v.map((x) => shapeOf(x));
  if (!v || typeof v !== "object") return v;
  // Under properties/patternProperties the keys are field names ("title" can be a real field), never docs.
  const names = parent === "properties" || parent === "patternProperties";
  return Object.fromEntries(Object.entries(v).filter(([k]) => names || !DOC_KEYS.has(k)).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, shapeOf(x, k)]));
}
/** Union paths, tags and components. A component name a later part defines with a different shape is
 *  renamed for that part (Name_<label>) and the part's $refs are rewritten, so every operation keeps its
 *  own exact types (Sim: core's V2Error is not the v2 parts' V2Error). Same shape: the first part's wording. */
function mergeSpecs(docs, labels = docs.map((_, i) => `part${i}`)) {
  const doc = structuredClone(docs[0]), renamed = [];
  doc.paths ??= {}; doc.components ??= {};
  docs.slice(1).forEach((src, i) => {
    const label = labels[i + 1].replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    const renames = new Map();
    for (const [section, entries] of Object.entries(src.components ?? {}))
      for (const [k, v] of Object.entries(entries ?? {})) {
        const have = doc.components[section]?.[k];
        if (have !== undefined && JSON.stringify(shapeOf(have)) !== JSON.stringify(shapeOf(v))) renames.set(`#/components/${section}/${k}`, `#/components/${section}/${k}_${label}`);
      }
    const rewrite = (v) => Array.isArray(v) ? v.map(rewrite) : v && typeof v === "object"
      ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "$ref" && renames.has(x) ? renames.get(x) : rewrite(x)])) : v;
    const d = rewrite(src);
    for (const [p, o] of Object.entries(d.paths ?? {})) doc.paths[p] = { ...(doc.paths[p] ?? {}), ...o };
    for (const [section, entries] of Object.entries(d.components ?? {})) {
      doc.components[section] ??= {};
      for (const [k, v] of Object.entries(entries ?? {})) {
        const key = renames.has(`#/components/${section}/${k}`) ? `${k}_${label}` : k;
        if (key !== k) renamed.push(`${section}.${k} -> ${key}`);
        if (!(key in doc.components[section])) doc.components[section][key] = v;
      }
    }
    const names = new Set((doc.tags ?? []).map((t) => t.name));
    for (const t of d.tags ?? []) if (!names.has(t.name)) (doc.tags ??= []).push(t);
  });
  return { doc, renamed };
}
function countOps(text) { const d = parseSpec(text); return d ? Object.values(d.paths ?? {}).reduce((n, o) => n + Object.keys(o).filter((m) => METHODS.includes(m)).length, 0) : 0; }
// Auth the proxy injects, from the contract's securitySchemes. An apiKey header wins over bearer when both
// exist: it is the scheme older released backends accept (Chatwoot master documents bearer "from v4.19.0",
// while the latest release v4.18.0 only accepts api_access_token).
function authFrom(doc) {
  const schemes = Object.values(doc.components?.securitySchemes ?? doc.securityDefinitions ?? {});
  const header = schemes.find((x) => x?.type === "apiKey" && x.in === "header" && typeof x.name === "string");
  if (header) return { style: "header", name: header.name };
  // Cookie-identified backends (OpenMAIC: an owner cookie + a signed access cookie). The proxy holds the
  // jar server-side per workspace; UPSTREAM_TOKEN fills this named cookie, UPSTREAM_COOKIES the rest.
  const cookie = schemes.find((x) => x?.type === "apiKey" && x.in === "cookie" && typeof x.name === "string");
  if (cookie) return { style: "cookie", name: cookie.name };
  if (schemes.some((x) => (x?.type === "http" && /^bearer$/i.test(x.scheme ?? "")) || x?.type === "oauth2" || x?.type === "openIdConnect")) return { style: "bearer", name: "authorization" };
  // No securitySchemes: FastAPI apps that read the key with Header(alias="X-API-Key") publish it as a plain
  // header parameter on every operation (Dograh v1.48.0, 2026-10-10). Without this the proxy generated
  // auth "none" and every live call would have been a 401. Take the key-like header most operations carry.
  const counts = new Map();
  let total = 0;
  for (const item of Object.values(doc.paths ?? {})) for (const [m, op] of Object.entries(item ?? {})) {
    if (!["get", "post", "put", "patch", "delete"].includes(m)) continue;
    total++;
    for (const p of [...(item.parameters ?? []), ...(op?.parameters ?? [])]) {
      if (p?.in === "header" && /^(x-)?api[-_]?key$|^api[-_]?access[-_]?token$|^x-auth-token$/i.test(p.name ?? "")) counts.set(p.name, (counts.get(p.name) ?? 0) + 1);
    }
  }
  const [best] = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  if (best && best[1] * 2 >= total) return { style: "header", name: best[0] };
  return { style: "none", name: "" };
}
function tool(bin, pkgName) {
  for (const c of [join(here, "../node_modules/.bin", bin), process.env[`OSA_${bin.replace(/-/g, "_").toUpperCase()}`]]) if (c && existsSync(c)) return c;
  if (spawnSync(bin, ["--version"]).status === 0) return bin;
  console.error(`${bin} not found. Install the kit engines once: (cd ${join(here, "..")} && npm install)  [${pkgName}]`);
  process.exit(2);
}
function contract(root) {
  const name = opt("name") ?? basename(root).toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const outRoot = opt("out") ?? ".";
  const dir = join(outRoot, "src/core/api", name);
  mkdirSync(dir, { recursive: true });
  let spec = opt("spec"), source;
  if (spec) source = `provided spec ${spec}`;
  else {
    const d = detect(root);
    if (d.checkedInSpecs.length) {
      // Rank by operations actually parsed: a bundled JSON spec beats an unbundled YAML index whose
      // external $refs break once copied (Chatwoot: swagger/index.yml sorted first and failed).
      const ranked = d.checkedInSpecs.map((f) => ({ f, n: countOps(readFileSync(join(root, f), "utf8")) })).sort((a, b) => b.n - a.n);
      const best = ranked[0];
      if (!best || best.n === 0) { console.error(`no checked-in spec parsed to operations (${d.checkedInSpecs.join(", ")}); bundle one to JSON and pass --spec`); process.exit(1); }
      // One API split across files (Sim: core + 7 v2 parts) vs alternate copies of one API (Chatwoot):
      // merge the parts whose paths don't overlap the ones already taken; overlapping files are alternates.
      const parts = splitParts(ranked.filter((r) => r.n > 0).map((r) => ({ f: r.f, n: r.n, doc: parseSpec(readFileSync(join(root, r.f), "utf8")) })));
      if (parts.length > 1) {
        const merged = mergeSpecs(parts.map((p) => p.doc), parts.map((p) => basename(p.f, extname(p.f)).replace(/^openapi-?/, "") || "part"));
        spec = join(dir, "contract.merged.json");
        writeFileSync(spec, JSON.stringify(merged.doc, null, 2));
        source = `${parts.length} checked-in spec parts merged (${parts.map((p) => `${p.f} ${p.n}`).join(", ")}; ${parts.reduce((n, p) => n + p.n, 0)} ops${merged.renamed.length ? `; renamed per part: ${merged.renamed.join(", ")}` : ""})`;
      } else {
        spec = join(root, best.f);
        source = `checked-in spec ${best.f} (${best.n} ops${ranked.length > 1 ? `; picked from ${ranked.length} candidates, pass --spec to override` : ""})`;
      }
    }
    else {
      spec = join(dir, "contract.draft.json");
      const r = spawnSync("node", [join(here, "routes-scan.mjs"), root, "--out", spec, "--title", name], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
      if (r.status !== 0) process.exit(r.status ?? 1);
      source = `ast-grep draft (${r.stdout.trim()})`;
    }
  }
  const specText = readFileSync(spec, "utf8");
  if (!spec.startsWith(dir)) writeFileSync(join(dir, `contract${extname(spec)}`), specText);
  const oat = tool("openapi-typescript", "openapi-typescript");
  // --default-non-nullable=false: a request field with a server default (FastAPI: font_size=48) stays optional.
  // openapi-typescript 7 defaults to true, which made every defaulted field required in request bodies, so
  // a client couldn't send {job_id, clip_index} to OpenShorts' /api/subtitle (Cutline cycle, 2026-10-05).
  const g = spawnSync(oat, [spec, "-o", join(dir, "schema.ts"), "--root-types", "--alphabetize", "--default-non-nullable=false"], { encoding: "utf8" });
  if (g.status !== 0) { console.error(g.stderr || g.stdout); process.exit(1); }
  const doc = parseSpec(specText) ?? {};
  const all = Object.entries(doc.paths ?? {}).flatMap(([p, o]) => Object.keys(o).filter((m) => ["get", "post", "put", "patch", "delete"].includes(m)).map((m) => ({ m, p, id: o[m].operationId, catchall: o[m]["x-osa-catchall"], tags: o[m].tags ?? [] })));
  if (!all.length && !doc["x-osa-draft"]) { console.error(`0 operations parsed from ${source}: pass a bundled JSON spec with --spec`); process.exit(1); }
  // --exclude-tags "Users (admin),/\(admin\)$/,API keys": operations a tenant must never reach through the proxy
  // (Immich: admin user management, database backups, API-key minting). Entries in /slashes/ are regexes.
  const excludeArg = opt("exclude-tags");
  const matchers = (excludeArg ?? "").split(",").map((x) => x.trim()).filter(Boolean)
    .map((x) => (/^\/.+\/$/.test(x) ? ((t) => new RegExp(x.slice(1, -1)).test(t)) : ((t) => t === x)));
  // --exclude-paths "re:^/api/v1/(superuser|credentials),/api/v1/organizations": by path, for specs whose tags
  // don't separate admin from tenant routes (Dograh tags all 206 operations "main"). Plain entries are path
  // prefixes; "re:" marks a regex (paths start with "/", so the tags' /slash/ form would be ambiguous).
  const excludePathArg = opt("exclude-paths");
  const pathMatchers = (excludePathArg ?? "").split(",").map((x) => x.trim()).filter(Boolean)
    .map((x) => (x.startsWith("re:") ? ((p) => new RegExp(x.slice(3)).test(p)) : ((p) => p.startsWith(x))));
  const excluded = all.filter((o) => o.tags.some((t) => matchers.some((f) => f(t))) || pathMatchers.some((f) => f(o.p)));
  const ops = all.filter((o) => !excluded.includes(o));
  const exclBy = [excludeArg && `--exclude-tags ${excludeArg}`, excludePathArg && `--exclude-paths ${excludePathArg}`].filter(Boolean).join(" ");
  if ((excludeArg || excludePathArg) && !ops.length) { console.error(`${exclBy} removed all ${all.length} operations: nothing left to allowlist`); process.exit(1); }
  const auth = authFrom(doc);
  const Pascal = name.replace(/(^|[-_])(\w)/g, (_, __, c) => c.toUpperCase());
  writeFileSync(join(dir, "client.ts"), `// GENERATED by osa-kit/adapter/adapt.mjs from ${source}. Regenerate; don't hand-edit.
// Pure core: no window/DOM. The platform passes fetch + the proxy base URL, so web (Lovable) and
// native (Expo) share this client. Types come from schema.ts (openapi-typescript, MIT); requests from
// openapi-fetch (MIT). Credentials never live here: the server-side proxy adds them.
import createClient, { type Client } from "openapi-fetch";
import type { paths } from "./schema.ts";

export type ${Pascal}Paths = paths;
export type ${Pascal}Client = Client<paths>;

/** baseUrl is the proxy route, e.g. "/api/${name}/<orgId>". */
export function create${Pascal}Client(baseUrl: string, fetchImpl: typeof fetch = fetch): ${Pascal}Client {
  return createClient<paths>({ baseUrl, fetch: fetchImpl });
}

/** Operations in the contract (method, path). Used by the proxy allowlist and the mock. */
export const ${Pascal.toUpperCase()}_OPERATIONS = ${JSON.stringify(ops.map(({ m, p, catchall }) => (catchall ? [m, p, catchall] : [m, p])))} as const;
`);
  const UPPER = Pascal.toUpperCase();
  // --proxy none: no generic forwarder. Use it when the backend MOVES MONEY or mutates customer data: even an
  // allowlisted pass-through lets the browser call those operations around the approval gate (found on the
  // Tollgate/Autumn launch). Write a gated server handler that re-checks approvals instead.
  const proxyMode = opt("proxy") ?? "all";
  if (!["all", "reads", "none"].includes(proxyMode)) { console.error(`--proxy must be all, reads or none (got ${proxyMode})`); process.exit(2); }
  if (proxyMode !== "none") writeFileSync(join(dir, "proxy.ts"), readFileSync(join(here, "templates/proxy.ts.tmpl"), "utf8")
    .replaceAll("__UPPER__", UPPER).replaceAll("__PASCAL__", Pascal).replaceAll("__NAME__", name)
    .replace("__AUTH__", JSON.stringify(auth))
    .replace("__PROXY_METHODS__", proxyMode === "reads" ? '["get"]' : "null"));
  // Smoke test: runs under node --test in the gate's core-tests engine. Proves the client builds the
  // right URLs for a real operation and the proxy refuses anything outside the contract.
  const first = ops.find((o) => o.m === "get") ?? ops[0];
  if (first) {
    const samplePath = first.p.replace(/\{[^}]+\}/g, "1");
    // A GET with a path parameter drives the traversal, pinning and auth-injection tests.
    const pinned = ops.find((o) => o.m === "get" && /\{\w+\}/.test(o.p));
    const pinName = pinned ? (/\{(\w+)\}/.exec(pinned.p)?.[1] ?? "") : "";
    const pathFor = (v) => (pinned ? pinned.p.replace(/\{[^}]+\}/g, v) : "");
    const pinTests = !pinned || proxyMode === "none" ? "" : `
test("${name}: proxy refuses dot-segment paths that would land outside the allowlisted path", async () => {
  const env = { UPSTREAM_URL: "http://upstream.invalid", FETCH: (async () => new Response("{}")) as typeof fetch };
  for (const p of [${JSON.stringify(pathFor(".."))}, ${JSON.stringify(pathFor("%2e%2e"))}, ${JSON.stringify(pathFor("1%2F..%2F2"))}, ${JSON.stringify(pathFor("1?x=1"))}]) {
    const res = await handle${Pascal}Proxy(new Request("http://app.test/x"), env, p);
    assert.equal(res.status, 400, p);
  }
});

test("${name}: proxy pins {${pinName}} to the workspace and injects the contract's auth", async () => {
  const sent: Request[] = [];
  const env = {
    UPSTREAM_URL: "http://upstream.invalid",
    UPSTREAM_TOKEN: "tok",
    PIN: { ${JSON.stringify(pinName)}: "1" },
    FETCH: (async (u: string | URL | Request, i?: RequestInit) => { sent.push(new Request(u, i)); return new Response("{}", { status: 200 }); }) as typeof fetch,
  };
  const other = await handle${Pascal}Proxy(new Request("http://app.test/x"), env, ${JSON.stringify(pathFor("2"))});
  assert.equal(other.status, 403);
  const mine = await handle${Pascal}Proxy(new Request("http://app.test/x"), env, ${JSON.stringify(pathFor("1"))});
  assert.equal(mine.status, 200);
  assert.equal(sent.length, 1);
  const h = sent[0]?.headers;
  ${auth.style === "header" ? `assert.equal(h?.get(${JSON.stringify(auth.name)}), "tok");${
    // Headers are case-insensitive: when the API key itself travels in Authorization (Postiz), that IS the
    // header we just checked; asserting it absent made the generated test contradict itself (Cutline, 2026-10-05).
    auth.name.toLowerCase() === "authorization" ? "" : `
  assert.equal(h?.get("authorization"), null);`}` : auth.style === "bearer" ? `assert.equal(h?.get("authorization"), "Bearer tok");` : auth.style === "cookie" ? `assert.equal(h?.get("cookie"), ${JSON.stringify(auth.name + "=tok")});
  assert.equal(h?.get("authorization"), null);` : `assert.equal(h?.get("authorization"), null);`}
});
`;
    const testsDir = join(outRoot, "tests/core");
    mkdirSync(testsDir, { recursive: true });
    writeFileSync(join(testsDir, `api-${name}.test.ts`), `// GENERATED by osa-kit/adapter/adapt.mjs: contract smoke test for ${name}.
import { test } from "node:test";
import assert from "node:assert/strict";
import { create${Pascal}Client } from "../../src/core/api/${name}/client.ts";
${proxyMode === "none" ? "" : `import { handle${Pascal}Proxy } from "../../src/core/api/${name}/proxy.ts";\n`}
test("${name}: client calls the proxy base URL for ${first.m.toUpperCase()} ${first.p}", async () => {
  const seen: string[] = [];
  const fakeFetch = (async (input: Request | string | URL) => {
    seen.push(typeof input === "string" || input instanceof URL ? String(input) : input.url);
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  const c = create${Pascal}Client("http://app.test/api/${name}/org1", fakeFetch);
  // Narrow structural view of the client: keeps the test independent of each operation's param types.
  const call = c.${first.m.toUpperCase()} as unknown as (path: string, init: { params: { path: Record<string, number> } }) => Promise<{ response: Response }>;
  const r = await call(${JSON.stringify(first.p)}, { params: { path: ${JSON.stringify(Object.fromEntries([...first.p.matchAll(/\{(\w+)\}/g)].map(([, n]) => [n, 1])))} } });
  assert.equal(r.response.status, 200);
  assert.equal(new URL(seen[0]!).pathname, "/api/${name}/org1${samplePath}");
});

${proxyMode === "reads" && ops.some((o) => o.m !== "get") ? `test("${name}: read-only proxy refuses the contract's writes (they go through gated handlers)", async () => {
  const w = ${JSON.stringify(ops.find((o) => o.m !== "get") ?? {})};
  const res = await handle${Pascal}Proxy(new Request("http://app.test/x", { method: w.m.toUpperCase(), body: "{}" }), { UPSTREAM_URL: "http://upstream.invalid", FETCH: (async () => new Response("{}")) as typeof fetch }, w.p.replace(/\{[^}]+\}/g, "1"));
  assert.equal(res.status, 403);
});

` : ""}${proxyMode === "none" ? "" : `test("${name}: proxy refuses operations outside the contract", async () => {
  const res = await handle${Pascal}Proxy(new Request("http://app.test/x", { method: "DELETE" }), { UPSTREAM_URL: "http://upstream.invalid" }, "/definitely/not/in/contract");
  assert.equal(res.status, 403);
});
`}${pinTests}`);
  }
  // The client needs openapi-fetch (MIT). Add it to the Lovable project's package.json if absent;
  // Lovable installs dependencies on sync, locally run your package manager.
  const pj = join(outRoot, "package.json");
  if (existsSync(pj)) {
    const j = JSON.parse(readFileSync(pj, "utf8"));
    if (!j.dependencies?.["openapi-fetch"]) {
      j.dependencies = { ...(j.dependencies ?? {}), "openapi-fetch": "^0.17.0" };
      writeFileSync(pj, JSON.stringify(j, null, 2) + "\n");
      console.log("  + openapi-fetch added to package.json dependencies (run bun install / npm install)");
    }
  }
  // Copyleft engine (Rosa/Immich, AGPL): declare the boundary so the gate's engine-isolation check holds it.
  // The engine's own npm packages (its SDK) are forbidden in the app; only the adapter imports the client.
  const pkgFiles = walk(root).filter((f) => /(^|\/)package\.json$/.test(f));
  const lic = licenseOf(root, pkgFiles.map((f) => { try { return readFileSync(f, "utf8"); } catch { return ""; } }));
  let engineNote = "";
  if (lic.copyleft && lic.copyleft !== "unknown") {
    const names = pkgFiles.map((f) => { try { return JSON.parse(readFileSync(f, "utf8")).name; } catch { return undefined; } }).filter((n) => typeof n === "string" && n);
    // Plus the engine's own scope by name (@immich/ for "immich"): a partial checkout can miss the SDK's package.json.
    const forbid = [...new Set([`@${name}/`, ...names.map((n) => (n.startsWith("@") ? `${n.split("/")[0]}/` : n))])].sort();
    const cfgPath = join(outRoot, "osa.engines.json");
    const cfg = existsSync(cfgPath) ? JSON.parse(readFileSync(cfgPath, "utf8")) : { engines: [] };
    const entry = { name, license: lic.spdx, copyleft: lic.copyleft, client: `src/core/api/${name}/`, adapters: [`src/core/engines/${name}.ts`], forbidPackages: forbid, note: "Separate-program model: run the engine unmodified on its own host; reach it over HTTP. Not legal advice." };
    const prev = cfg.engines.find((e) => e.name === name);
    cfg.engines = [...cfg.engines.filter((e) => e.name !== name), prev ? { ...entry, adapters: prev.adapters ?? entry.adapters, forbidPackages: [...new Set([...(prev.forbidPackages ?? []), ...forbid])].sort() } : entry];
    writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + "\n");
    engineNote = `\n- **License: ${lic.spdx} (${lic.copyleft}).** Boundary declared in \`osa.engines.json\`: only \`src/core/engines/${name}.ts\` may import this client; packages ${forbid.join(", ") || "(none found)"} must never be dependencies. The gate's engine-isolation check fails otherwise.`;
    console.log(`  ! ${lic.spdx} engine: boundary written to osa.engines.json (gate: engine-isolation)`);
  } else if (lic.copyleft === "unknown") console.log("  ? license unknown: read the repo's LICENSE before adopting (not legal advice)");
  const drafts = ops.length && doc["x-osa-draft"];
  writeFileSync(join(dir, "ADAPTER.md"), `# ${name}: adapted API

- Source repo: \`${root}\`
- Contract: ${source}${drafts ? "\n- **Draft contract:** bodies and responses are TODO. Confirm each operation against x-osa-source before shipping; replace with the backend's real spec as soon as it can emit one." : ""}
- Operations: ${ops.length}${engineNote}${excluded.length ? `\n- Excluded (${excluded.length}): by \`${exclBy}\`. Never allowlisted in the proxy (schema.ts still types them; don't call them from tenant code): ${excluded.map((o) => `${o.m.toUpperCase()} ${o.p}`).join(", ")}` : ""}
- Files: \`schema.ts\` (types), \`client.ts\` (typed client), \`proxy.ts\` (server-side forwarder with contract allowlist).
- Dependency to add to package.json: \`openapi-fetch\` (MIT).

Wire-up in the Lovable project:
1. Implement the domain adapter (Mock + Live) against \`${Pascal}Client\`; Live uses \`create${Pascal}Client("/api/${name}/" + orgId)\`.
2. Mount \`handle${Pascal}Proxy\` server-side; UPSTREAM_URL/UPSTREAM_TOKEN live in server env only. Set \`PIN\` (e.g. the tenant's account id) so one workspace can't address another's resources. Auth from the contract: ${auth.style}${auth.name && auth.style === "header" ? ` (\`${auth.name}\` header)` : ""}; override with AUTH_STYLE.
3. Add a test-script line per kept operation to OSA_SPEC.md; run the gate.
`);
  console.log(`${name}: ${ops.length} operations from ${source}${excluded.length ? ` (${excluded.length} excluded by ${[excludeArg && "--exclude-tags", excludePathArg && "--exclude-paths"].filter(Boolean).join(" and ")})` : ""}\n  -> ${relative(process.cwd(), dir)}/{schema.ts,client.ts,${proxyMode === "none" ? "" : "proxy.ts,"}ADAPTER.md}`);
}

if (cmd === "detect") console.log(JSON.stringify(detect(repo), null, 2));
else if (cmd === "contract") contract(repo);
else if (cmd === "typed-ws") {
  // License gate first: declarations of copyleft code are still that code.
  const lic = detect(repo).license;
  if (lic.copyleft) { console.error(`license gate: ${lic.spdx} (${lic.copyleft}); vendoring its types needs a human decision`); process.exit(3); }
  const r = spawnSync("node", [join(here, "typed-ws.mjs"), "emit", repo, ...rest], { stdio: "inherit" });
  process.exit(r.status ?? 1);
}
else { console.error(`unknown command ${cmd}`); process.exit(2); }

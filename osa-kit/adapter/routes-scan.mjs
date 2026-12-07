#!/usr/bin/env node
// Universal route extractor: any backend repo -> draft OpenAPI 3.1 contract.
// Built on ast-grep (MIT, tree-sitter based): real syntax trees, not regex, for Rust, C#, Go, Java,
// TypeScript/JavaScript and PHP. Python decorators use a line scan (ast-grep python decorator
// patterns are unreliable).
//
// Usage: node osa-kit/adapter/routes-scan.mjs <repo-dir> [--out contract.draft.json] [--title Name]
//
// The draft is the START of a contract, not the end: every operation carries x-osa-source (file:line)
// and x-osa-confidence. Bodies and responses are TODO. Prefer a real spec when the backend can emit
// one (utoipa, Swashbuckle, NSwag, springdoc, FastAPI): see adapt.mjs, which tries that first.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const repo = argv[0];
const opt = (k) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : undefined; };
if (!repo || !existsSync(repo)) { console.error("usage: routes-scan.mjs <repo-dir> [--out file] [--title name]"); process.exit(2); }

function sgBin() {
  for (const c of [process.env.AST_GREP, join(here, "../node_modules/.bin/ast-grep"), "ast-grep", "sg"]) {
    if (!c) continue;
    if (spawnSync(c, ["--version"], { encoding: "utf8" }).status === 0) return c;
  }
  console.error("ast-grep not found: npm i -D @ast-grep/cli (MIT), or set AST_GREP=/path/to/ast-grep");
  process.exit(2);
}
const SG = sgBin();
const IGNORE = ["--globs", "!**/node_modules/**", "--globs", "!**/target/**", "--globs", "!**/bin/**", "--globs", "!**/obj/**", "--globs", "!**/vendor/**", "--globs", "!**/*test*/**", "--globs", "!**/*Test*/**"];
function sg(lang, pattern) {
  const r = spawnSync(SG, ["run", "-l", lang, "-p", pattern, "--json=compact", ...IGNORE, repo], { encoding: "utf8", maxBuffer: 256 << 20 });
  try { return JSON.parse(r.stdout || "[]"); } catch { return []; }
}
const v = (m, k) => m.metaVariables?.single?.[k]?.text;
const str = (s) => (s ?? "").trim().replace(/^[@$]?["'`]|["'`]$/g, "");
const rel = (f) => relative(repo, f);
const lineAfter = (file, line, re, span = 12) => {
  const lines = readFileSync(file, "utf8").split("\n").slice(line, line + span).join("\n");
  return lines.match(re)?.[1];
};
const METHODS = ["get", "post", "put", "patch", "delete"];
const routes = [];
const add = (method, path, file, line, handler, confidence, prefix = "") => routes.push({ method: method.toLowerCase(), path: joinPath(prefix, path), file: rel(file), line: line + 1, handler, confidence });
const joinPath = (a, b) => `/${[a, b].map((s) => (s ?? "").replace(/^\/+|\/+$/g, "")).filter(Boolean).join("/")}`;

// ---------------- Rust: utoipa annotations (richest), axum builders, actix/rocket attributes
for (const m of sg("rust", "#[utoipa::path($$$A)]")) {
  const method = m.text.match(/\b(get|post|put|patch|delete)\b/)?.[1];
  const path = m.text.match(/path\s*=\s*"([^"]*)"/)?.[1] ?? "";
  if (method) add(method, path, m.file, m.range.start.line, lineAfter(m.file, m.range.end.line, /fn\s+(\w+)/), "high");
}
for (const m of sg("rust", "$R.route($P, $M)")) {
  for (const [, method, h] of (v(m, "M") ?? "").matchAll(/\b(get|post|put|patch|delete)\s*\(\s*([\w:]+)/g)) add(method, str(v(m, "P")), m.file, m.range.start.line, h?.split("::").pop(), "medium");
}
for (const method of METHODS) {
  for (const m of sg("rust", `#[${method}($P)]`)) add(method, str(v(m, "P")), m.file, m.range.start.line, lineAfter(m.file, m.range.end.line, /fn\s+(\w+)/), "medium");
}

// ---------------- C#: minimal APIs (+ MapGroup prefixes) and MVC controllers
{
  const groups = new Map(); // file -> var -> prefix
  for (const m of sg("csharp", "var $V = $E;")) {
    const p = v(m, "E")?.match(/MapGroup\(\s*"([^"]*)"/)?.[1];
    if (p === undefined) continue;
    const base = v(m, "E").match(/^(\w+)\.MapGroup/)?.[1];
    if (!groups.has(m.file)) groups.set(m.file, new Map());
    groups.get(m.file).set(v(m, "V"), { p, base });
  }
  const prefixOf = (file, name) => {
    const g = groups.get(file); let out = "", n = name, guard = 0;
    while (g?.has(n) && guard++ < 5) { const e = g.get(n); out = joinPath(e.p, out); n = e.base; }
    return out;
  };
  for (const method of METHODS) {
    const M = method[0].toUpperCase() + method.slice(1);
    for (const m of sg("csharp", `$G.Map${M}($P, $$$R)`)) {
      const h = (m.metaVariables?.multi?.R ?? []).map((x) => x.text).find((t) => /^[A-Z]\w*$/.test(t));
      const g = v(m, "G");
      add(method, str(v(m, "P")), m.file, m.range.start.line, h, groups.get(m.file)?.has(g) ? "medium" : "low", prefixOf(m.file, g));
    }
    // Controllers: [HttpGet("x")] or [HttpGet] + class-level [Route("api/[controller]")]
    for (const pat of [`[Http${M}($P)]`, `[Http${M}]`]) {
      for (const m of sg("csharp", pat)) {
        const src = readFileSync(m.file, "utf8");
        const cls = src.match(/class\s+(\w+?)(Controller)?\b/)?.[1] ?? "";
        const route = (src.match(/\[Route\(\s*"([^"]*)"\s*\)\]/)?.[1] ?? "").replace("[controller]", cls.toLowerCase());
        add(method, str(v(m, "P")), m.file, m.range.start.line, lineAfter(m.file, m.range.end.line, /\s(\w+)\s*\(/), "medium", route);
      }
    }
  }
}

// ---------------- Go: gin/echo (GET), chi/fiber (Get), net/http + gorilla (HandleFunc)
for (const method of METHODS) {
  for (const name of [method.toUpperCase(), method[0].toUpperCase() + method.slice(1)]) {
    for (const m of sg("go", `$R.${name}($P, $$$H)`)) {
      if (!/^"/.test(v(m, "P") ?? "")) continue;
      add(method, str(v(m, "P")), m.file, m.range.start.line, (m.metaVariables?.multi?.H ?? []).map((x) => x.text).filter((t) => /^[\w.]+$/.test(t)).pop()?.split(".").pop(), "medium");
    }
  }
}
for (const m of sg("go", "$R.HandleFunc($P, $H)")) {
  const p = str(v(m, "P"));
  const [meth, path] = /^(GET|POST|PUT|PATCH|DELETE)\s+(\/.*)$/.exec(p)?.slice(1) ?? ["get", p]; // Go 1.22 "GET /x" patterns
  add(meth, path, m.file, m.range.start.line, v(m, "H")?.split(".").pop(), /^[A-Z]/.test(p) ? "medium" : "low");
}

// ---------------- Java/Kotlin Spring
for (const method of METHODS) {
  const A = method[0].toUpperCase() + method.slice(1);
  for (const m of sg("java", `@${A}Mapping($P)`)) {
    const src = readFileSync(m.file, "utf8");
    const base = src.match(/@RequestMapping\(\s*(?:value\s*=\s*|path\s*=\s*)?"([^"]*)"/)?.[1] ?? "";
    const p = v(m, "P")?.match(/"([^"]*)"/)?.[1] ?? "";
    add(method, p, m.file, m.range.start.line, lineAfter(m.file, m.range.end.line, /\s(\w+)\s*\(/), "medium", base);
  }
}

// ---------------- TypeScript/JavaScript: express/hono/fastify style app.get("/x", ...)
for (const lang of ["ts", "js"]) {
  for (const method of METHODS) {
    for (const m of sg(lang, `$R.${method}($P, $$$H)`)) {
      const p = v(m, "P") ?? "";
      if (!/^["'`]\//.test(p) || !/^(app|router|server|api|r|routes|hono|fastify)$/i.test(v(m, "R") ?? "")) continue;
      add(method, str(p), m.file, m.range.start.line, undefined, "medium");
    }
  }
}

// ---------------- TypeScript/JavaScript: Next.js App Router route handlers (file-based routing)
// app/api/stages/[id]/route.ts exporting GET/PATCH -> GET|PATCH /api/stages/{id}. The URL comes from the
// folder path, not from any call in the code, so the express-style scan above finds nothing (OpenMAIC:
// 73 route files, 0 operations before this). Route groups "(x)" and parallel slots "@x" don't appear in
// the URL; private folders "_x" are not routable; "[...p]" / "[[...p]]" are catch-alls (x-osa-catchall).
const NEXT_ROUTE = /(?:^|\/)(?:src\/)?app\/(.*\/)?route\.(?:ts|tsx|js|mjs)$/;
const NEXT_VERBS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);
const catchalls = new Map(); // normalized path -> catch-all param name
function nextPath(file) {
  const m = NEXT_ROUTE.exec(rel(file));
  if (!m) return null;
  const segs = (m[1] ?? "").split("/").filter(Boolean);
  if (segs.some((s) => s.startsWith("_"))) return null;
  let catchall;
  const out = segs
    .filter((s) => !/^\(.*\)$/.test(s) && !s.startsWith("@"))
    .map((s) => {
      const all = /^\[\[?\.\.\.(\w+)\]\]?$/.exec(s);
      if (all) { catchall = all[1]; return `{${all[1]}}`; }
      const one = /^\[(\w+)\]$/.exec(s);
      return one ? `{${one[1]}}` : s;
    });
  return { path: `/${out.join("/")}`, catchall };
}
for (const lang of ["ts", "tsx", "js"]) {
  const hits = [
    ...sg(lang, "export async function $N($$$A) { $$$B }"),
    ...sg(lang, "export function $N($$$A) { $$$B }"),
    ...sg(lang, "export const $N = $E"),
  ];
  for (const m of hits) {
    const verb = v(m, "N");
    if (!NEXT_VERBS.has(verb)) continue;
    const np = nextPath(m.file);
    if (!np) continue;
    if (np.catchall) catchalls.set(np.path, np.catchall);
    add(verb, np.path, m.file, m.range.start.line, undefined, "high");
  }
}
// Re-exports: export { GET, POST } / export { handler as GET } (line scan: ast-grep has no clean pattern).
{
  const r = spawnSync("grep", ["-rnE", "--include=route.ts", "--include=route.js", "--include=route.tsx", "--include=route.mjs", "^export \\{[^}]*\\}", repo], { encoding: "utf8", maxBuffer: 64 << 20 });
  for (const l of (r.stdout ?? "").split("\n").filter(Boolean)) {
    const [, file, line, text] = l.match(/^(.*?):(\d+):(.*)$/) ?? [];
    if (!file || /node_modules\//.test(file)) continue;
    const np = nextPath(file);
    if (!np) continue;
    for (const [, name, alias] of (text.match(/\{([^}]*)\}/)?.[1] ?? "").matchAll(/(\w+)(?:\s+as\s+(\w+))?/g)) {
      const verb = alias ?? name;
      if (!NEXT_VERBS.has(verb)) continue;
      if (np.catchall) catchalls.set(np.path, np.catchall);
      add(verb, np.path, file, Number(line) - 1, undefined, "medium");
    }
  }
}

// ---------------- PHP: Laravel Route::get and Symfony #[Route]
for (const method of METHODS) {
  for (const m of sg("php", `Route::${method}($P, $$$H)`)) add(method, str(v(m, "P")), m.file, m.range.start.line, undefined, "medium");
}
{
  const r = spawnSync("grep", ["-rnE", "--include=*.php", "#\\[Route\\(", repo], { encoding: "utf8", maxBuffer: 64 << 20 });
  for (const l of (r.stdout ?? "").split("\n").filter(Boolean)) {
    const [, file, line, text] = l.match(/^(.*?):(\d+):(.*)$/) ?? [];
    if (!file || /vendor\//.test(file)) continue;
    const p = text.match(/Route\(\s*(?:path:\s*)?'([^']*)'/)?.[1];
    const ms = [...(text.match(/methods:\s*\[([^\]]*)\]/)?.[1] ?? "'GET'").matchAll(/'(\w+)'/g)].map((x) => x[1]);
    if (p) for (const mm of ms) add(mm, p, file, Number(line) - 1, undefined, "low");
  }
}

// ---------------- Python: FastAPI/Flask decorators (line scan)
{
  const r = spawnSync("grep", ["-rnE", "--include=*.py", "@\\w+\\.(get|post|put|patch|delete|route)\\(", repo], { encoding: "utf8", maxBuffer: 64 << 20 });
  for (const l of (r.stdout ?? "").split("\n").filter(Boolean)) {
    const [, file, line, text] = l.match(/^(.*?):(\d+):(.*)$/) ?? [];
    if (!file || /(test|venv|site-packages)/.test(file)) continue;
    const [, verb, p] = text.match(/@\w+\.(get|post|put|patch|delete|route)\(\s*["']([^"']*)["']/) ?? [];
    if (!verb) continue;
    const verbs = verb === "route" ? [...(text.match(/methods\s*=\s*\[([^\]]*)\]/)?.[1] ?? "'GET'").matchAll(/["'](\w+)["']/g)].map((x) => x[1]) : [verb];
    for (const vb of verbs) add(vb, p, file, Number(line) - 1, lineAfter(file, Number(line), /def\s+(\w+)/, 4), "medium");
  }
}

// ---------------- build the draft OpenAPI 3.1
const norm = (p) => p
  .replace(/\{(\w+)(?::[^}]*)?\??\}/g, "{$1}")          // {id:int} {id?} -> {id}
  .replace(/:(\w+)\??/g, "{$1}")                          // :id -> {id}
  .replace(/<(?:\w+:)?(\w+)>/g, "{$1}")                   // <int:id> (Flask) -> {id}
  .replace(/\/+/g, "/").replace(/(.)\/$/, "$1");
const paramType = (raw, name) => (new RegExp(`\\{${name}:(int|long)|<int:${name}>`).test(raw) ? "integer" : "string");
const seen = new Set();
const paths = {};
for (const r of routes) {
  const p = norm(r.path);
  const key = `${r.method} ${p}`;
  if (seen.has(key)) continue;
  seen.add(key);
  const params = [...p.matchAll(/\{(\w+)\}/g)].map(([, n]) => ({ name: n, in: "path", required: true, schema: { type: paramType(r.path, n) } }));
  const opId = (r.handler && !/^\d/.test(r.handler) ? r.handler : `${r.method}_${p.replace(/[{}]/g, "").replace(/[^\w]+/g, "_").replace(/^_|_$/g, "") || "root"}`);
  (paths[p] ??= {})[r.method] = {
    operationId: opId,
    ...(params.length ? { parameters: params } : {}),
    ...(["post", "put", "patch"].includes(r.method) ? { requestBody: { content: { "application/json": { schema: { description: "TODO: confirm body shape from source" } } } } } : {}),
    responses: { 200: { description: "TODO: confirm response shape from source", content: { "application/json": { schema: {} } } } },
    ...(catchalls.has(p) ? { "x-osa-catchall": catchalls.get(p) } : {}),
    "x-osa-source": `${r.file}:${r.line}`,
    "x-osa-confidence": r.confidence,
  };
}
// Unique operationIds (handler names repeat across modules)
const ids = new Map();
for (const ops of Object.values(paths)) for (const o of Object.values(ops)) { const n = ids.get(o.operationId) ?? 0; ids.set(o.operationId, n + 1); if (n) o.operationId = `${o.operationId}_${n + 1}`; }

const doc = {
  openapi: "3.1.0",
  info: { title: opt("title") ?? repo.split("/").filter(Boolean).pop(), version: "0.0.0-draft", description: "Draft contract extracted by OSA routes-scan (ast-grep). Review every TODO before generating a client." },
  "x-osa-draft": true,
  paths: Object.fromEntries(Object.entries(paths).sort(([a], [b]) => a.localeCompare(b))),
};
const out = opt("out") ?? "contract.draft.json";
writeFileSync(out, JSON.stringify(doc, null, 2));
const byConf = routes.reduce((a, r) => ((a[r.confidence] = (a[r.confidence] ?? 0) + 1), a), {});
console.log(`${seen.size} operations on ${Object.keys(paths).length} paths -> ${out}  (confidence: ${JSON.stringify(byConf)})`);

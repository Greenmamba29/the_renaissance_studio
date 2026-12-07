#!/usr/bin/env node
// OSA typed-ws route: TypeScript backends whose contract is a discriminated union of messages over a
// WebSocket (no OpenAPI to generate from). Added 2026-10-03 for AgentSystemLabs/agent-office, where
// `detect` called the office an HTTP service and the contract route would have drafted the wrong thing:
// its HTTP routes are reads, and the control plane is 108 message kinds on one socket.
//
//   emit  : declarations only (.d.ts, no runtime code) of the union, from the pinned checkout, into
//           <out>/vendor/<name>/, plus the upstream LICENSE, plus a policy skeleton in
//           <out>/src/core/<name>/policy.ts where EVERY kind starts as deny. The skeleton is checked with
//           `satisfies Record<Kind, Rule>`, so a kind upstream adds fails the typecheck until classified.
//   drift : asks the compiler for the union's kinds and diffs them against a policy file's keys.
//           Exit 0 same, 1 drift, 2 could not read. A text scan missed 6 of 108 kinds on agent-office
//           (nested unions in another file); the compiler doesn't.
//   kinds : prints the kinds (JSON).
//
// Usage:
//   node osa-kit/adapter/typed-ws.mjs emit  <repo> --entry src/shared/protocol.ts --union ClientMsg --name agentoffice --out <project> [--pin v0.1.206@7f7211e]
//   node osa-kit/adapter/typed-ws.mjs drift <repo> --entry src/shared/protocol.ts --union ClientMsg --policy <project>/src/core/agentoffice/policy.ts [--json]
//   node osa-kit/adapter/typed-ws.mjs kinds <repo> --entry src/shared/protocol.ts --union ClientMsg
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep, posix } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
let ts;
try {
  ts = require("typescript");
} catch {
  console.error("typed-ws needs typescript: cd osa-kit && npm install");
  process.exit(2);
}

const COMPILER = { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext, strict: true, skipLibCheck: true, types: [] };

/** The union's discriminant values, read by the type checker. Throws on anything it can't read exactly. */
export function unionKinds(entryFile, unionName, discriminant) {
  const program = ts.createProgram([entryFile], { ...COMPILER, noEmit: true });
  const checker = program.getTypeChecker();
  const sf = program.getSourceFile(entryFile);
  const mod = sf && checker.getSymbolAtLocation(sf);
  if (!mod) throw new Error(`${entryFile} is not a module`);
  const sym = checker.getExportsOfModule(mod).find((s) => s.getName() === unionName);
  if (!sym) throw new Error(`${unionName} is not exported from ${entryFile}`);
  const target = sym.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym) : sym;
  const type = checker.getDeclaredTypeOfSymbol(target);
  const members = type.isUnion() ? type.types : [type];
  const keys = discriminant ? [discriminant] : ["t", "type", "kind", "op", "event"];
  const key = keys.find((k) => members.every((m) => checker.getPropertyOfType(m, k)));
  if (!key) throw new Error(`no discriminant shared by every member of ${unionName} (tried ${keys.join(", ")})`);
  const kinds = new Set();
  for (const m of members) {
    const lit = checker.getTypeOfSymbol(checker.getPropertyOfType(m, key));
    for (const l of lit.isUnion() ? lit.types : [lit]) {
      if (!l.isStringLiteral()) throw new Error(`member ${checker.typeToString(m)} has a non-literal ${key}`);
      kinds.add(l.value);
    }
  }
  return { discriminant: key, kinds: [...kinds].sort() };
}

/** Kinds a policy file classifies: the keys of its `POLICY = { ... } satisfies` object. */
export function policyKinds(policyFile) {
  const src = readFileSync(policyFile, "utf8");
  const start = src.indexOf("export const POLICY = {");
  const end = src.indexOf("} as const satisfies", start);
  if (start < 0 || end < 0) throw new Error(`${policyFile} has no "export const POLICY = { ... } as const satisfies" block`);
  return [...src.slice(start, end).matchAll(/^\s*["']([^"']+)["']\s*:\s*\{/gm)].map((m) => m[1]).sort();
}

export function drift(entryFile, unionName, policyFile, discriminant) {
  const { kinds } = unionKinds(entryFile, unionName, discriminant);
  const ours = new Set(policyKinds(policyFile));
  const theirs = new Set(kinds);
  return { upstream: kinds.length, policy: ours.size, added: kinds.filter((k) => !ours.has(k)), removed: [...ours].filter((k) => !theirs.has(k)).sort() };
}

function commonDir(files) {
  const parts = files.map((f) => dirname(f).split(sep));
  const first = parts[0] ?? [];
  let n = first.length;
  for (const p of parts) { let i = 0; while (i < n && p[i] === first[i]) i++; n = i; }
  return first.slice(0, n).join(sep) || sep;
}

/** Emit declarations of the entry file and everything it imports inside the repo. No runtime code. */
export function emitDeclarations(repo, entryFile, outDir) {
  const root = resolve(repo);
  const probe = ts.createProgram([entryFile], { ...COMPILER, noEmit: true });
  const local = probe.getSourceFiles().map((s) => resolve(s.fileName)).filter((f) => f.startsWith(root + sep) && !f.includes(`${sep}node_modules${sep}`));
  const rootDir = commonDir(local);
  const program = ts.createProgram([entryFile], { ...COMPILER, declaration: true, emitDeclarationOnly: true, outDir, rootDir, noEmitOnError: false });
  const written = [];
  const res = program.emit(undefined, (file, text) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); written.push(file); });
  const errors = ts.getPreEmitDiagnostics(program).concat(res.diagnostics).filter((d) => d.category === ts.DiagnosticCategory.Error);
  if (!written.length) throw new Error("no declarations emitted");
  if (written.some((f) => !f.endsWith(".d.ts"))) throw new Error("emitted something other than declarations");
  const entryDts = join(outDir, relative(rootDir, entryFile)).replace(/\.tsx?$/, ".d.ts");
  return { written, entryDts, errors: errors.map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n")) };
}

function policySkeleton({ name, union, discriminant, kinds, importPath, repoLabel, pin }) {
  const rows = kinds.map((k) => `  ${JSON.stringify(k)}: { action: "deny", risk: "high", humanOnly: true, domain: ${JSON.stringify(k.split(/[.:/_-]/)[0] ?? "")}, why: "TODO: classify" },`).join("\n");
  return `// OSA policy for ${repoLabel}${pin ? `, pinned at ${pin}` : ""}. Generated by osa-kit/adapter/typed-ws.mjs.
// Every ${union} kind has exactly one rule. Every kind starts as deny: classify each one (pass for reads,
// gate for anything that changes state, spends money, publishes or deletes) with a reason from the
// upstream handler. \`satisfies Record<Kind, Rule>\` fails the typecheck on a kind upstream adds.
import type { ${union} } from ${JSON.stringify(importPath)};

export type Kind = ${union}[${JSON.stringify(discriminant)}];
export type Risk = "low" | "medium" | "high";
export type Action = "pass" | "gate" | "deny";
export interface Rule {
  /** pass: read-only, forwarded. gate: needs an approved request. deny: never forwarded. */
  action: Action;
  risk: Risk;
  /** No workspace policy can auto-approve it: a named human must. */
  humanOnly: boolean;
  domain: string;
  why: string;
}

export const PINNED = ${JSON.stringify({ name, pin: pin ?? null })} as const;

export const POLICY = {
${rows}
} as const satisfies Record<Kind, Rule>;

export function ruleFor(kind: string): Rule | undefined {
  return Object.prototype.hasOwnProperty.call(POLICY, kind) ? (POLICY as Record<string, Rule>)[kind] : undefined;
}
`;
}

function main() {
  const [cmd, repo, ...rest] = process.argv.slice(2);
  const opt = (k) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : undefined; };
  const usage = () => { console.error("usage: typed-ws.mjs emit|drift|kinds <repo> --entry <file> --union <Name> [...]"); process.exit(2); };
  if (!cmd || !repo || !existsSync(repo)) usage();
  const entry = opt("entry"), union = opt("union"), disc = opt("discriminant");
  if (!entry || !union) usage();
  const entryFile = resolve(repo, entry);
  if (!existsSync(entryFile)) { console.error(`no ${entry} in ${repo}`); process.exit(2); }
  try {
    if (cmd === "kinds") {
      console.log(JSON.stringify(unionKinds(entryFile, union, disc), null, 2));
    } else if (cmd === "drift") {
      const policy = opt("policy");
      if (!policy || !existsSync(policy)) usage();
      const d = drift(entryFile, union, resolve(policy), disc);
      if (rest.includes("--json")) console.log(JSON.stringify(d, null, 2));
      else {
        console.log(`${union}: ${d.upstream} kinds upstream; policy: ${d.policy}`);
        if (d.added.length) console.log(`  new upstream (unclassified; refused until classified): ${d.added.join(", ")}`);
        if (d.removed.length) console.log(`  gone upstream (remove from the policy): ${d.removed.join(", ")}`);
        if (!d.added.length && !d.removed.length) console.log("  no drift");
      }
      process.exit(d.added.length || d.removed.length ? 1 : 0);
    } else if (cmd === "emit") {
      const name = opt("name"), out = opt("out");
      if (!name || !/^[a-z][a-z0-9-]*$/.test(name) || !out) { console.error("emit needs --name <lowercase> --out <project>"); process.exit(2); }
      const vendor = join(resolve(out), "vendor", name);
      const { written, entryDts, errors } = emitDeclarations(repo, entryFile, vendor);
      const lic = readdirSync(repo).find((f) => /^(LICEN[CS]E|COPYING)(\.(md|txt))?$/i.test(f));
      if (lic) copyFileSync(join(repo, lic), join(vendor, lic));
      const { discriminant, kinds } = unionKinds(entryFile, union, disc);
      const coreDir = join(resolve(out), "src/core", name);
      mkdirSync(coreDir, { recursive: true });
      const policyFile = join(coreDir, "policy.ts");
      const importPath = relative(coreDir, entryDts).split(sep).join(posix.sep).replace(/\.d\.ts$/, ".js");
      const repoLabel = rest.includes("--label") ? opt("label") : relative(process.cwd(), resolve(repo)) || repo;
      if (existsSync(policyFile)) console.log(`  policy exists, left as is: ${relative(process.cwd(), policyFile)} (run drift to compare)`);
      else writeFileSync(policyFile, policySkeleton({ name, union, discriminant, kinds, importPath: importPath.startsWith(".") ? importPath : `./${importPath}`, repoLabel, pin: opt("pin") }));
      writeFileSync(join(vendor, "VENDORED.md"), `# ${name}: vendored types\n\n- From: \`${repoLabel}\`${opt("pin") ? ` at ${opt("pin")}` : ""}\n- Entry: \`${entry}\`, union \`${union}\` (discriminant \`${discriminant}\`, ${kinds.length} kinds)\n- Declarations only (${written.length} .d.ts files, no runtime code) plus the upstream licence${lic ? ` (\`${lic}\`)` : " (none found: check the licence before shipping)"}.\n- Regenerate from a new pin with \`typed-ws.mjs emit\`; compare with \`typed-ws.mjs drift\`.\n`);
      console.log(`${name}: ${kinds.length} ${union} kinds (by ${discriminant}); ${written.length} declaration files -> ${relative(process.cwd(), vendor)}${errors.length ? `\n  note: ${errors.length} upstream type errors (declarations still emitted): ${errors.slice(0, 3).join(" | ")}` : ""}`);
    } else usage();
  } catch (e) {
    console.error(`typed-ws ${cmd}: ${e.message}`);
    process.exit(2);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();

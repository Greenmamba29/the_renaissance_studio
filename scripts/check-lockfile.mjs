#!/usr/bin/env node
// Fails if a lockfile downloads packages from anywhere but the public npm registry.
// Why: Lovable's sandbox sometimes writes its private build-cache URL into bun.lock
// (e.g. https://europe-west1-npm.pkg.dev/lovable-core-prod/sandbox-npm-cache/...). That mirror isn't ours:
// it can change or close at any time and has returned 403 outside Lovable. Found on Tollgate, Switchboard and
// the launchpad, 2026-10-01.
// Fix: in bun.lock set the URL field of each listed entry to "" (bun then uses the public registry; the
// sha512 integrity is unchanged because the tarballs are identical), then `bun install --frozen-lockfile`.
// Also fails (COO sweep, 2026-11-17) if bun.lock is not lockfileVersion 1 or declares a nested (scoped) override:
// Lovable runs Bun 1.3, which prints "Ignoring lockfile" for either, re-resolves every package and silently drops
// the security pins. Lock with `npx bun@1.3.14`; replace a nested override by pinning the nested lock entry.
// Usage: node scripts/check-lockfile.mjs [lockfile...]   (default: bun.lock and package-lock.json if present)
import { existsSync, readFileSync } from "node:fs";

const files = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ["bun.lock", "package-lock.json"].filter((f) => existsSync(f));
if (!files.length) {
  console.log("check:lockfile: no lockfile found, nothing to check");
  process.exit(0);
}
const bad = [];
for (const f of files) {
  for (const u of readFileSync(f, "utf8").match(/https?:\/\/[^"\s]+\.tgz/g) ?? []) {
    if (!u.startsWith("https://registry.npmjs.org/")) bad.push(`${f}: ${u}`);
  }
}
for (const f of files.filter((x) => x.endsWith("bun.lock"))) {
  const text = readFileSync(f, "utf8");
  const v = /"lockfileVersion":\s*(\d+)/.exec(text)?.[1];
  if (v && v !== "1") bad.push(`${f}: lockfileVersion ${v} (Lovable's Bun 1.3 reads only 1; relock with npx bun@1.3.14)`);
  const ov = /\n  "overrides": \{([\s\S]*?)\n  \},?\n/.exec(text)?.[1] ?? "";
  if (/":\s*\{/.test(ov)) bad.push(`${f}: nested override (Bun 1.3 can't parse it; pin the nested lock entry instead)`);
}
if (bad.length) {
  console.error(
    `check:lockfile: ${bad.length} lockfile problem(s) (URLs outside registry.npmjs.org, version, overrides):\n  ${bad.join("\n  ")}`,
  );
  console.error(
    'Fix: set each URL field to "" in bun.lock, then run `bun install --frozen-lockfile`.',
  );
  process.exit(1);
}
console.log(`check:lockfile: ${files.join(", ")} use the public npm registry only`);

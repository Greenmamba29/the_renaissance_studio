---
name: rea
description: "REA (Reverse-Engineer As tests): take in code you didn't write by recording what upstream actually does as a golden test suite, proving it with a negative control, then changing it only by red-green TDD. Use to reverse engineer a repo, port or adapt a module, characterize legacy behaviour, or before modifying any sourced engine."
---
Read `SOUL.md` (repo root) before anything else: fix first, an exception is the last resort.


# REA — Reverse-Engineer As tests

Code you did not write is understood by **running it and recording it**, not by reading it. REA turns
that recording into the test suite, then hands every change to test-driven development. It is the TDD
companion to Launch Master: Launch Master decides *what* to ship; REA proves *what the sourced code does*
before anything ships on top of it.

Tooling lives in `Greenmamba29/conductor-s-launchpad`: `osa-kit/rea/` (method in `README.md`, `rea.mjs`),
`osa-kit/adapter/parity.mjs`, `osa-kit/skills/skill-scan.mjs`. Use the Pocock skills as the discipline
inside each step: `tdd` (seams, red→green, no tautological tests), `codebase-design` (seam/depth vocabulary),
`diagnosing-bugs` (tight feedback loop whenever anything goes red). In claude.ai they are the
`mattpocock-skills:*` plugin; in Claude Code install them with `node osa-kit/skills/vendor.mjs install pocock`.

## Step 0 — Classify the repo
`node osa-kit/rea/rea.mjs seams <repo>` → `kind`:
- **skill** (SKILL.md / plugin manifests only) → go to *Skill intake* below; no app is built.
- **app** / **skill+app** with a user-facing surface (web app, API, OpenAPI, Docker) → full REA, then the
  Launch Master pipeline. A skill+app whose only CLI is agent tooling is treated as a skill.
- **data** (a list, dataset, spec) → REA on the repo's own parser/validator, ship a typed feed.
- **native** (C/C++/console/desktop with no API) → park or reject; record goldens only where CI has the
  toolchain. Copyleft or platform-circumvention projects are rejected at the license gate.
Tell the user the classification table before building.

## Step 1 — Agree the seams
List the seams you will test at (highest available: CLI, HTTP route, pure function, file format), one
line each on what it catches and misses. Confirm with the user unless they said to proceed; if they are
away, pick the highest seam, say so, and continue.

## Step 2 — Reference runner on unmodified upstream
Write a runner that drives upstream **exactly as vendored** through parity's protocol (one JSON fixture
on stdin → one JSON result on stdout). Copy upstream files verbatim; never patch them to make things pass.

## Step 3 — Characterize
Fixtures: one real input at the pin + small edge cases (empty, repeat, unicode, boundary).
`node osa-kit/rea/rea.mjs characterize --fixtures f.json --ref "<runner>" --out golden.json`.
Pin the upstream SHA next to the golden. Secrets never enter fixtures (redact at capture).

## Step 4 — Port to TypeScript, quirks included
Implement until `rea.mjs verify --golden g --port "<cmd>"` is GREEN. The parity layer reproduces upstream
behaviour **including its bugs**; label it "do not fix".

## Step 5 — Negative control (mandatory)
`node osa-kit/rea/rea.mjs control --golden g --port "<cmd>" --mutant "<cmd --mutant>"`.
The mutant is a deliberate small bug. If it survives, the golden cannot catch bugs: add fixtures until it
dies. Report the control result in every summary.

## Step 6 — Change only through red tests
Each deliberate difference from upstream = one test, named after the upstream quirk, that asserts the
quirk exists in the golden **and** that the product layer differs. Run it, see RED, implement the
smallest slice, see GREEN. One vertical slice per cycle (Pocock `tdd`). Refactor only after GREEN, during
review (Pocock `code-review`).

## Step 7 — Learn
Anything that surprised you (false positive, missing path, wrong assumption) becomes a fixture plus a
test in `osa-kit/tests/` in the same cycle, shown red on the old kit and green on the new.

## Skill intake (for `kind: skill`)
1. Add a pinned entry to `osa-kit/skills/vendor.json` (full SHA, license read from the LICENSE file,
   include/exclude paths, conditions such as telemetry opt-outs).
2. `node osa-kit/skills/vendor.mjs check <id>` (every include path exists at the pin).
3. `node osa-kit/skills/skill-scan.mjs <repo>/<skills dir>`: frontmatter, remote-script exec,
   prompt injection, secret access (blocking); destructive ops and trigger hijack (medium). Triage
   every finding as true or false positive; a false positive becomes a scanner fixture + test.
4. Exclude anything with a blocking finding; rewrite hijacking descriptions on install.
5. `node osa-kit/skills/vendor.mjs install <id> --to <skills dir>` (re-scans, writes THIRD_PARTY_NOTICES.md).

## Report
Classification table · seams chosen · golden (fixtures, pin) · control result · quirks found and which
were changed (each with its test) · tests added (red→green) · conditions/risks.

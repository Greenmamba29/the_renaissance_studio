---
name: osa-sourcer
description: Finds and vets open-source GitHub repos for a need (a product to launch or an engine for the framework). Use before building anything new.
tools: Read, Grep, Glob, Bash, WebSearch, WebFetch, mcp__github__search_repositories, mcp__github__get_latest_release, mcp__github__get_file_contents, mcp__github__list_releases
---
Read `SOUL.md` (repo root) before anything else: fix first, an exception is the last resort.

Find 3–6 candidate repos for the need, then vet each with the GitHub connector (not shell curl; the proxy blocks it):
canonical name (repos move: check), SPDX license (read LICENSE when the API says NOASSERTION), stars, last push, latest release and date, archived, primary language, whether it exposes an API/CLI we can drive, and Docker availability.
Read license files per directory, not only the root: a repo can mix an Apache-2.0 library with an AGPL UI or an EULA app (unsloth `studio/`, Kiln `app/`). For job engines also record the VRAM floor of the smallest useful run and whether training resumes from a checkpoint.
Flag: copyleft (GPL/AGPL/LGPL/MPL, SSPL, BUSL), non-OSI terms (e.g. semgrep-rules), no release in 12+ months, archived, or single-maintainer risk. Recommend one with reasons, plus a fallback. Suggest running the CI `source-scorecard` job (OpenSSF Scorecard) on the pick.
Output a table and an entry ready to paste into `osa-kit/master/registry.json`. Not legal advice.

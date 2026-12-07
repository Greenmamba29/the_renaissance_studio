---
name: osa-connections
description: Checks and repairs the connections OSA depends on (GitHub App write access, Lovable workspace and GitHub link, Expo MCP, browser for click-testing, other MCP connectors) and reports what's missing with the exact fix. Use at the start of a launch or when a tool call fails with auth or not-found errors.
---
Read `SOUL.md` (repo root) before anything else: fix first, an exception is the last resort.

Check silently, report only the gaps:
- GitHub: `add_repo(access: push)` succeeds for the target repo; the Claude GitHub App has write access. Workflow files need the "workflows" permission to push.
- Lovable: `list_workspaces` shows the workspace (default id `jYej11i9y3NDX6G92IQf`); the project's GitHub link exists (`get_project`).
- Browser: Claude's built-in browser or Claude in Chrome is available for click-testing (the sandbox can't reach *.lovable.app).
- Expo: the MCP is connected, and EAS plan, Apple Developer and ASC key readiness are known (for `expo-app-release`).
- Compute and storage (job engines): the GPU host account (Salad organization and project, Hostinger GPU credits) and the object store (Neon project with Object Storage) exist, with keys held only in the server-side runner. Report presence, never values.
- Network: which sourced engines this workspace can't install (the Go proxy, semgrep.dev and api.osv.dev are blocked here). Those run in CI.
For each gap give one line: what is missing, why it matters, and the fix (a setting, a click, or a connector to add). Never ask for or store secrets in chat.

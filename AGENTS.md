# Agent instructions

These instructions apply to every coding agent working in this repository, including Qwen, OpenCode, and Orinth. They are mandatory.

## Read first

Before changing code:

1. Read this file.
2. For Liquid engine, filter, tag, or fixture tasks, read `.agents/skills/fhir-template-compat/SKILL.md` and `.agents/skills/fhir-template-compat/PROJECT_CONTEXT.md`.
3. For spec implementation tasks, load skill `spec-runner` (`.agents/skills/spec-runner/SKILL.md`), and when editing `src/static/**` also load `codemirror5-vanilla-ui` (`.agents/skills/codemirror5-vanilla-ui/SKILL.md`).
4. Read `specs/ORDER.md`, the folder's `00-order.md`, and the single spec file being implemented.
5. Inspect only the target implementation and test files named by that spec. Confirm that "Current behavior" matches the worktree.

Do not implement several specs in one change unless the user explicitly runs an orchestrated queue that dispatches one isolated subagent per spec sequentially. Keep each subagent focused on a single spec.

## Specs and order

`specs/ORDER.md` is the master execution order across all tracks. Numbered compatibility specs `01`, `02`, `04`, `05`, and `06` are historical and absent from disk; do not recreate them.

Active tracks, each with its own `00-order.md`:

- `specs/runtime/` — `01` (Node 26 + mocha 12.0.3) and `02` (`WorkerPool` 0-CPU guard + `module.registerHooks()`) are implemented.
- `specs/web-ui/usability/` — `01–20` are implemented (including collapse Files pane, fold sidebar sections, grouped `Includes ▾` popover + create-missing-include, and add/import/save HL7v2 samples).
- `specs/web-ui/theme/` — `01–04` (CSS color tokens, `fhir` CodeMirror theme, Light/Dark/System control, inline SVG icons) are implemented.
- `specs/web-ui/editor/` — `01–05` (HL7v2/Liquid/JSON coloring, Liquid folding, Liquid beautifier, mouse-over debug values, bottom Chrome-style Debug drawer) are implemented.
- `specs/web-ui/projects/` — `01–11` (manifest, empty/baseline starters, local/GitHub open, project conversion, project save, official 139 samples) are implemented.
- `specs/liquid-template-compat/` — `03` is verified; `07` (`generate_uuid` empty/null alignment) is specified and stays separate from Web UI changes.
- `specs/mcp/` — `01` (`/mcp` gate + read-only tools + `convert`) `02` (create/edit customers, `directions`, `write_template`), `03` (per-customer tests), and `04` (validate/send) are implemented.

Do not mix a compatibility spec and a Web UI spec in the same change.

## MCP server

- Code lives in `src/lib/mcp/`; `/mcp` is registered only from `src/routes.js` (Studio), never from `src/runtime.js`.
- The endpoint is fail-closed: 404 unless `MCP_ENABLED=true` and `CONVERT_API_KEY` is non-empty. Keep that gate, the bearer check, and the Host/Origin check in front of every tool.
- MCP tools call the existing lib functions in-process (customers, pipelines, send). Do not duplicate conversion logic in `src/lib/mcp/`.
- MCP tools work on customers under `CUSTOMERS_ROOT`. They never write vendored templates, samples, or fixtures (see Working rules).
- Never accept plaintext secrets in tool arguments; only `secretRef` URIs. Never log request bodies.
- Dependency exception: the MCP track may use `@modelcontextprotocol/server`, `@modelcontextprotocol/node`, `zod`, and the dev dependency `@modelcontextprotocol/client`. Use no other MCP package (not the 1.x `@modelcontextprotocol/sdk`, which pulls in Express 5).

## Working rules

- **Liquid templates are immutable to agents by default.** Never hand-edit, reformat, rename, delete, or create a vendored `*.liquid` file under `src/templates/` or `src/service-templates/`. The only allowed template change is an explicit user-requested upstream sync using `make sync-templates`.
- Expected-result fixtures (`test/e2e-test/liquid-fixtures/Expected/**`) are immutable by default. Only sync them when the user explicitly requests `make sync-expected-results`.
- Bundled HL7v2 UI sample messages (`src/sample-data/**`) are immutable by default. Only sync them when the user explicitly requests `make sync-hl7v2-samples`.
- Make the smallest change that satisfies the selected spec.
- Preserve existing behavior unless the spec explicitly requires a change.
- Never weaken, delete, skip, or rewrite a failing test merely to make the suite pass.
- Do not update expected output from this project's output. Expected output must come from the pinned Microsoft upstream revision (`253307fe6063a42b024ef7dbeb6aae157f1c2f61`).
- Do not add a dependency unless the spec requires it and existing dependencies cannot meet the need.
- Do not edit unrelated files or revert work that was already present.
- If upstream behavior is ambiguous, conflicting, or cannot be verified, stop that part of the task and report the evidence and the open decision. Do not guess.

## Required validation

For code changes, run focused tests during iteration and run full validation before completion:

```sh
npm test
npm run eslint
```

To avoid flooding model context with the pre-existing `Bundle.entry` regression stack traces (`109` known compatibility failures on host), agents may run `node scripts/test-summary.mjs`, which executes the real `npm test`, `npm run eslint`, and `git diff --check`, saves the full output to `/tmp/fhir-converter-test.log`, and prints exact pass/fail counts plus any non-baseline failures.

If a command cannot run, report the exact command and the blocking error. Do not report the task as fully validated.

## End rules

Before ending a task:

1. Check `git diff --check` and inspect `git status --short`.
2. Confirm only files in the selected spec's scope changed, and zero files under `src/templates/`, `src/sample-data/`, or `test/e2e-test/liquid-fixtures/` were modified without explicit user sync authorization.
3. Report the behavior changed, tests run, pass/fail counts, and any remaining failures.
4. State explicitly whether the selected spec's acceptance criteria are met, and update the spec's `**Status:**` header (plus its folder `00-order.md` row) when met.
5. Do not claim "100% compatible" unless all `132` pinned official Microsoft `v7.0` expected-output cases and all Liquid helper unit tests pass against unmodified upstream `v7.0` templates.
6. Update `PROJECT_CONTEXT.md` when a compatibility or runtime baseline changes. Mark unresolved items as open questions.
7. **Commit policy:** Do not commit during ad-hoc tasks unless the user explicitly requests commits. When the user invokes the orchestrated queue in `commit` mode (e.g. `/implement-queue commit`), create **one local git commit per passing spec** on a dedicated branch (`feat/ide-specs`) and never push unless explicitly asked.

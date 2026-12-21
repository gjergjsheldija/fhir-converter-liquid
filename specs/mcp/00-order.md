# MCP server specs

An MCP endpoint at `/mcp` on the Studio Express app lets an agent (Claude Code, OpenCode, Cowork) manage customers, edit their inbound (HL7v2 → FHIR) and outbound (FHIR → HL7v2) templates, store and run per-customer test cases, and send results. Tools call the existing lib functions in the same process.

The MCP works on **customers** (`customers/<id>/`, root `CUSTOMERS_ROOT`), not Web UI projects. C-CDA is out of scope for now.

## Rules

1. Implement one numbered spec, then stop.
2. Read `AGENTS.md`, this file, then the spec, then the files it names. If "Current behavior" does not match the worktree, stop and report the difference.
3. Edit only the files listed in that spec.
4. Never expose `src/templates/**`, `src/service-templates/**`, `src/reverse-templates/**`, `src/service-reverse-templates/**`, `src/sample-data/**`, or `test/e2e-test/liquid-fixtures/**` to MCP writes.
5. The only allowed new dependencies are the ones named in spec 01: `@modelcontextprotocol/server`, `@modelcontextprotocol/node`, `zod`, and the dev dependency `@modelcontextprotocol/client`.
6. `/mcp` is mounted only in `src/routes.js` (Studio). Never in `src/runtime.js`, never when `HEADLESS_RUNTIME` is on.
7. Do not commit unless the user explicitly asks.

## Order

| Spec | Status | File | What it changes |
| --- | --- | --- | --- |
| 01 | Done (2026-12-21) | `01-mount-mcp-read-and-convert.md` | Mount `/mcp` (fail-closed gate, bearer key, Host/Origin check); read-only customer and template tools plus `convert` in both directions. |
| 02 | Done (2026-12-21) | `02-create-and-edit-customers.md` | `create_customer` (directions, starting point), `update_customer_config`, `write_template`. |
| 03 | Done (2026-12-21) | `03-per-customer-test-cases.md` | `customers/<id>/tests/{inbound,outbound}/<case>/`; `add_test_case`, `list_test_cases`, `run_tests`. |
| 04 | Done (2026-12-21) | `04-validate-and-send.md` | `validate_fhir`, `fhir_send`, `hl7v2_send` with the audit line and the `ENABLE_OUTBOUND_DELIVERY` switch. |

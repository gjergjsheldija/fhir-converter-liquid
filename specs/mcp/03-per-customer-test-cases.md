# Spec 03: Per-customer test cases

**Status:** Done (2026-12-21). An MCP test stored an inbound `ADT_A01` and an outbound `MDM_T02` case on a baseline customer, both passed a second later (Provenance time and MSH-7 ignored), and the inbound case failed with a resource diff after `write_template` replaced `ADT_A01`. A duplicate case was refused. Switching off either timestamp rule makes the test fail. Requires specs 01 and 02. Follow `.agents/skills/spec-runner/SKILL.md`, `.agents/skills/test-baseline/SKILL.md`, and `AGENTS.md`.

## 1. Goal

Each customer has its own test folder. An agent can store a conversion's current output as a test case, list the cases, and run them all to see which outputs changed.

## 2. Current behavior

- No customer has a `tests/` folder, and nothing reads one.
- Web UI projects compare against `tests/expected/*.json` with `bundleResourceDiff` (`src/lib/projects/bundleResourceDiff.js`); customers have no equivalent.
- `runCustomerInbound` / `runCustomerOutbound` pass `projectRoot: customer.customerDir` to `runConversion`, which loads a site pack from that root; `tests/` is not part of a site pack.

If any of these is false, stop and report it.

## 3. Files you may edit

- `src/lib/customers/customerTests.js` and `customerTests.spec.js` (create both)
- `src/lib/mcp/mcp.js`, `src/lib/mcp/mcp.spec.js`
- `customers/example-hospital/README.md`: document the `tests/` layout
- `README.md`: the tool list in the MCP section
- This spec's status line, `specs/mcp/00-order.md`, `specs/ORDER.md`

No new dependency. Do not add test cases to `customers/example-hospital` in this spec.

## 4. Requirements

1. **Layout:** `customers/<id>/tests/<direction>/<case>/` with:
   - `case.yaml`: `{template, timezone?, description?}`
   - `input.hl7` (inbound) or `input.json` (outbound)
   - `expected.json` (inbound) or `expected.hl7` (outbound)
   `<case>` must match `CUSTOMER_ID_REGEX`.
2. **`add_test_case {customerId, direction, case, template, data, timezone?, description?, overwrite?}`**: runs the same conversion as `convert` (never delivers). If it succeeds, writes the three files with the output as the expected result. It refuses an existing case unless `overwrite: true`. A failed conversion writes nothing and returns `isError`.
3. **`list_test_cases {customerId, direction?}`** → `[{direction, case, template, description}]`.
4. **`run_tests {customerId, direction?, case?}`** → `{passed, failed, results: [{direction, case, ok, diff}]}`:
   - inbound: ok when the whole output equals the expected JSON after replacing the time in Provenance `text.div` ("generated on <ISO time>", stamped by the built-in templates) with a placeholder. When not ok, `diff` is `bundleResourceDiff(actual, expected)` for Bundles, otherwise a short message. (Exact match instead of the resource diff alone, because `bundleResourceDiff` sees no entries in a non-Bundle and always reports entries without an id as added and removed.)
   - outbound: compare segment by segment after splitting on `\r` or `\n`. Ignore MSH-7 (timestamp) and MSH-10 (control id). `diff` lists the differing segment indexes and both values.
   - A conversion error counts as failed and carries the error message.
5. Annotations: `add_test_case` `destructiveHint: true` (annotations are static, and `overwrite` can replace a case); `list_test_cases` and `run_tests` `readOnlyHint: true`.
6. `convert`, `add_test_case`, and `run_tests` share one conversion function (`convertForCustomer` in `customerTests.js`), so they cannot drift apart.
7. Tests use a temp `customersRoot`: add an inbound case and an outbound case, then run them (both pass); edit the template with `write_template` and run again (that case fails, with a diff); refuse a duplicate case without `overwrite`.

## 5. Validation

Focused: `src/lib/customers/customerTests.spec.js`, `src/lib/mcp/mcp.spec.js`. Final: `node scripts/test-summary.mjs`.

## 6. Acceptance criteria

- Test cases live only under the customer's own `tests/` folder.
- A stored case passes on an unchanged template and fails with a readable diff after a template change.
- MSH-7 and MSH-10 differences alone do not fail an outbound case.

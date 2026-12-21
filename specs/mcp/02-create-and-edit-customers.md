# Spec 02: Create and edit customers through MCP

**Status:** Done (2026-12-21). MCP tests created an inbound-only empty customer (converted only with its own template; refused outbound) and a baseline customer (converted `ADT_A01` with the built-in templates). Plaintext `auth.token`, a `customerId` change, an existing folder, and `../` template paths were refused. `example-hospital` loads with both directions. Requires spec 01. Follow `.agents/skills/spec-runner/SKILL.md`, `.agents/skills/test-baseline/SKILL.md`, and `AGENTS.md`.

## 1. Goal

An agent can create a customer with a chosen conversion type (directions plus starting point), change its non-secret configuration, and write templates into its `input/` or `output/` folder.

## 2. Current behavior

- Customers are folders under `CUSTOMERS_ROOT` with `config.yaml`, `input/`, `output/`. Nothing creates them; they are written by hand.
- `validateAndNormalizeConfig` (`src/lib/customers/customerConfig.js`) requires `customerId` (matching the folder, `CUSTOMER_ID_REGEX`) and a non-empty `name`, and returns only `customerId, name, description, inboundAuth, identifiers, hl7v2, targets, defaults`. Any other key, such as `directions`, is dropped.
- `loadCustomer` caches loaded customers; `clearCustomerCache` empties the cache.
- `/mcp` exposes only the read-only tools and `convert` from spec 01.

If any of these is false, stop and report it.

## 3. Files you may edit

- `src/lib/mcp/mcp.js`, `src/lib/mcp/mcp.spec.js`
- `src/lib/customers/customerConfig.js`: keep and validate `directions`; add `createCustomer`, `updateCustomerConfig`, and `writeCustomerTemplate`
- `src/lib/customers/customers.spec.js`: tests for those two functions
- `customers/example-hospital/README.md`: document `directions`
- `README.md`: the tool list in the MCP section
- This spec's status line, `specs/mcp/00-order.md`, `specs/ORDER.md`

No new dependency.

## 4. Requirements

1. **`directions`** in `config.yaml`: a non-empty subset of `["inbound", "outbound"]`, no duplicates. A missing value means both, so existing customers keep working. Keep it in the normalized config. `convert` (spec 01) returns `isError` for a direction the customer does not declare.
2. **`create_customer {customerId, name, directions, startingPoint: "empty"|"baseline", description?}`**:
   - Creates `customers/<id>/config.yaml` plus `input/` and/or `output/` for the declared directions. Refuse if the folder exists.
   - `empty` → `defaults.fallbackToBuiltin: false` (only the customer's own templates render).
   - `baseline` → `defaults.fallbackToBuiltin: true` (the built-in v7.0 `Hl7v2` / `FhirToHl7v2` templates apply until overridden).
   - `autoDeliverInbound` and `autoDeliverOutbound` are written as `false`. No `inboundAuth` or `targets` are written.
   - Validate the written file by calling `loadCustomer` with `bypassCache: true`; on failure remove the new folder.
3. **`update_customer_config {customerId, patch}`**: deep-merges `patch` into `identifiers`, `hl7v2`, `targets`, `defaults`, `directions`, `description`, `name`. Rejects `customerId`. Any `auth` object may only carry `secretRef` / `clientSecretRef` URIs (`env://`, `aws-sm://`, `vault://`, `infisical://`, `file://`), never a plaintext secret field. Validate before writing, then `clearCustomerCache`. Preserve the file's leading comment block.
4. **`write_template {customerId, direction, name, content}`**: writes `input/<name>.liquid` (inbound) or `output/<name>.liquid` (outbound). `name` must pass `isSafeRelativePath` and resolve inside that folder after `realpath`; partials (`_Name`) are allowed in subfolders. Max 1 MB. Then `clearCustomerCache`.
5. Annotations: `create_customer` `destructiveHint: false`; `update_customer_config` and `write_template` `destructiveHint: true, idempotentHint: true`. All `openWorldHint: false`.
6. Tests use a temp `customersRoot`: create empty and baseline customers; `convert` against a template written by `write_template`; reject a plaintext secret in `update_customer_config`; reject `../x` in `write_template`; refuse an existing folder.

## 5. Validation

Focused: `src/lib/mcp/mcp.spec.js` and `src/lib/customers/customers.spec.js`. Final: `node scripts/test-summary.mjs`.

## 6. Acceptance criteria

- A customer created as `inbound`-only + `empty` converts with its own template and refuses outbound.
- A `baseline` customer converts `ADT_A01` with no template of its own.
- No plaintext secret can be written through MCP.
- Existing `example-hospital` loads unchanged (both directions).

# Spec 01: Mount `/mcp` with read-only customer tools and convert

**Status:** Done (2026-12-21). 13 focused tests and a real-server smoke test: 404 with the gate off, 401 without the key, 403 for a foreign Origin, six read-only tools listed, inbound and outbound convert against `example-hospital`, and no delivery for an auto-deliver customer. Follow `.agents/skills/spec-runner/SKILL.md`, `.agents/skills/test-baseline/SKILL.md`, and `AGENTS.md`. Do not start another MCP spec in this change.

## 1. Goal

An MCP client can connect to `POST /mcp` on the Studio server over Streamable HTTP, list customers and templates, read a template, list Liquid filters, and run one conversion against a customer in either direction. The conversion never delivers anywhere.

## 2. Current behavior

- No route under `/mcp` exists. `src/routes.js` registers studio, convert, customers, projects, and fhir/ops routes, then `jsonErrorHandler`.
- `requireApiKey` (`src/middleware/headlessAndAuth.js`) passes every request when `CONVERT_API_KEY` is empty.
- `headlessGuard` returns 403 for any route not on its allowlist when `HEADLESS_RUNTIME` is on; `/mcp` is not on it.
- `listCustomers`, `loadCustomer`, `getRedactedCustomerSummary` (`src/lib/customers/customerConfig.js`) list and load customers; a loaded customer carries `templates.input` and `templates.output`.
- `runCustomerInbound` / `runCustomerOutbound` (`src/lib/customers/customerPipeline.js`) deliver when `deliver === true`, or when `deliver` is `undefined` and `defaults.autoDeliverInbound` / `autoDeliverOutbound` is true. Conversion failures come back as `status >= 400`; the correlation-ID check throws a 422.
- `readProjectTemplateSource(prep, name)` (`src/lib/conversions/runConversion.js`) reads a template from a directory with an optional fallback directory and returns `null` when missing.
- `external` from `src/lib/liquid-converter/liquid-helpers.js` is the filter list served by `GET /api/v1/helpers`.
- No MCP package is installed.

If any of these is false, stop and report it.

## 3. Files you may edit

- `package.json`, `package-lock.json`: add `@modelcontextprotocol/server`, `@modelcontextprotocol/node`, `zod` (dependencies) and `@modelcontextprotocol/client` (devDependency). No other package.
- `src/lib/mcp/mcp.js` and `src/lib/mcp/mcp.spec.js` (create both)
- `src/lib/customers/customerConfig.js`: export the existing `listLiquidTemplates` only
- `src/routes.js`: one call that registers `/mcp`
- `.env.example`: document `MCP_ENABLED` and `MCP_ALLOWED_HOSTS`
- `README.md`: one short "MCP server" section
- `AGENTS.md`: the MCP track line and dependency exception
- This spec's `**Status:**` line, the row in `specs/mcp/00-order.md`, and the track in `specs/ORDER.md`

## 4. Requirements

1. **Fail-closed gate.** On every request to `/mcp`, respond 404 unless `MCP_ENABLED === "true"` **and** `CONVERT_API_KEY` is non-empty. Read both per request.
2. **Auth.** Then require `Authorization: Bearer <CONVERT_API_KEY>` via `requireApiKey` (401 otherwise). The key grants access to every customer; per-customer `inboundAuth` is not checked by MCP tools.
3. **Host/Origin check (DNS-rebinding guard).** Allowed hostnames come from `MCP_ALLOWED_HOSTS` (comma-separated), default `localhost,127.0.0.1,[::1]`. Respond 403 when the `Host` hostname is not allowed, or when an `Origin` header is present and its hostname is not allowed.
4. **Transport.** Use `createMcpHandler` (stateless, a new `McpServer` per request) wrapped with `toNodeHandler`, mounted with `app.all("/mcp", …)` after `headlessGuard` and before `jsonErrorHandler`. Pass `req.body`, because `express.json` already read the stream.
5. **Tools** (all `readOnlyHint: true` except `convert`, which is `readOnlyHint: true, openWorldHint: false` because it writes nothing and calls nothing external):
   - `list_customers` → redacted summaries from `listCustomers`.
   - `get_customer {customerId}` → `getRedactedCustomerSummary(loadCustomer(...))`. Never the raw object.
   - `list_templates {customerId, direction: "inbound"|"outbound"}` → `{customer: [...], builtin: [...]}`; customer names from the loaded customer, built-in names from `listLiquidTemplates` over `HL7V2_LIQUID_TEMPLATE_LOCATION` (inbound) or `FHIR_TO_HL7V2_LIQUID_TEMPLATE_LOCATION` (outbound).
   - `read_template {customerId, direction, name}` → template source and `source: "customer"|"builtin"`, using the customer's `inputDir`/`outputDir` first and the built-in folder as fallback only when `defaults.fallbackToBuiltin` is not `false`. Missing → `isError`.
   - `list_filters` → `{name, description}` for each filter.
   - `convert {customerId, direction, template, data, timezone?}` → runs `runCustomerInbound` (data = HL7v2 text) or `runCustomerOutbound` (data = FHIR JSON string) with **`deliver: false`** explicitly. Returns the FHIR resource (inbound) or the HL7v2 message (outbound) as JSON text.
6. **Errors.** A thrown error or a result with `status >= 400` becomes a tool result with `isError: true` and the message. Never include the request body in an error or a log line.
7. **Tests** (`src/lib/mcp/mcp.spec.js`):
   - supertest: 404 when `MCP_ENABLED` is unset; 404 when the key is empty; 401 with a wrong key; 403 for a disallowed `Origin`.
   - `@modelcontextprotocol/client` against `app.listen(0)`: `listTools` returns the six tools; `list_customers` includes `example-hospital`; `convert` inbound `ADT_A01` returns a Bundle with a Patient; `convert` outbound `MDM_T02` returns text starting with `MSH|`; a bad template returns `isError`. Use the inline worker pool `{exec: convertInlineHl7v2}`.

## 5. Validation

```sh
env NODE_ENV=testing AI_OPENAI_API_KEY=test-mock-key NODE_OPTIONS="--import ./test/mocks/register-templategenerate-loader.mjs" npx mocha src/lib/mcp/mcp.spec.js --exit --timeout 10000
node scripts/test-summary.mjs
```

No new unexpected failures. ESLint and `git diff --check` pass.

## 6. Acceptance criteria

- With `MCP_ENABLED` unset or `CONVERT_API_KEY` empty, `/mcp` returns 404.
- With both set, a client with the key lists six tools and converts inbound and outbound against `example-hospital`.
- `convert` never delivers, even when the customer has `autoDeliverInbound` or `autoDeliverOutbound` on.
- No file under the immutable trees changed.
- Status, `specs/mcp/00-order.md`, and `specs/ORDER.md` say Done with the date.

# Spec 04: Validate and send through MCP

**Status:** Done (2026-12-21). Tests with an injected fetch: a customer send used the bearer token from its secretRef and its `conditional_update` mode; a plain-URL send carried no auth; both send tools were blocked by `ENABLE_OUTBOUND_DELIVERY=false` while validate still ran; an `MSA|AE` NACK returned `isError` with the ACK; audit lines held status, `mcp:<tool>@<host>`, and MSH-10 only. The real server listed 15 tools. Requires spec 01. Follow `.agents/skills/spec-runner/SKILL.md`, `.agents/skills/test-baseline/SKILL.md`, and `AGENTS.md`.

## 1. Goal

An agent can validate a FHIR resource, send it to a FHIR server, and send an HL7v2 message to a gateway, either to any URL or to a customer's configured target.

## 2. Current behavior

- `POST /api/v1/fhir/validate` and `POST /api/v1/fhir/send` call `validateResource` / `sendResource`. `POST /api/v1/hl7v2/send` calls `sendHl7v2ToGateway` (`src/lib/hl7v2/sendHl7v2.js`). All three take inline auth plus a `secretResolver`.
- `ENABLE_OUTBOUND_DELIVERY=false` (or `0`) blocks delivery only inside `customerPipeline.js` (`isOutboundDeliveryDisabled`, not exported). Calling `sendResource` or `sendHl7v2ToGateway` directly bypasses it.
- Customer `targets.fhirServer` and `targets.hl7v2Gateway` carry `baseUrl`, `timeoutMs`, and `auth` with `secretRef`s.

If any of these is false, stop and report it.

## 3. Files you may edit

- `src/lib/mcp/mcp.js`, `src/lib/mcp/mcp.spec.js`
- `src/lib/customers/customerPipeline.js`: export `isOutboundDeliveryDisabled` and `mapFhirDeliveryMode` only
- `src/routes.js`: pass `options.secretResolver` to the MCP route
- `README.md`: the tool list in the MCP section
- This spec's status line, `specs/mcp/00-order.md`, `specs/ORDER.md`

No new dependency.

## 4. Requirements

1. **Target choice.** Each tool takes either `customerId` (use that customer's target and its `auth` secretRefs) or `baseUrl` / `gatewayUrl` (any URL; the user chose to leave this open). Passing both, or neither, is an error.
2. **No inline secrets.** Tool arguments carry no tokens or passwords. Any URL auth must come from the customer target's `secretRef`.
3. **`validate_fhir {customerId|baseUrl, resource, profile?}`** → OperationOutcome. Annotation: `readOnlyHint: true, openWorldHint: true`.
4. **`fhir_send {customerId|baseUrl, resource, mode?: "standard"|"conditional_create"|"conditional_update"}`** → server response summary. The mode names match `targets.fhirServer.mode` and go through `mapFhirDeliveryMode`. With no `mode`, use the target's `mode` (`standard` for a plain URL). As in the existing Send route, the conditional modes only rewrite `batch`/`collection` Bundles. Annotation: `destructiveHint: true, openWorldHint: true`.
5. **`hl7v2_send {customerId|gatewayUrl, message, requireApplicationAck?}`** → ACK summary (ackCode, MSA-2). Annotation: `destructiveHint: true, openWorldHint: true`.
6. **Switch.** Both send tools return `isError` "Outbound delivery is disabled" when `isOutboundDeliveryDisabled()`. Validate is not blocked by it.
7. **Audit.** One audit line per send via `appendAuditAsync`. The line format is fixed (`status`, `template`, `controlId`), so `template` is `mcp:<tool>@<target host>` and `controlId` is MSH-10 for HL7v2 (empty for FHIR). Never the body.
8. Tests inject `fetchImpl` and a `secretResolver` (the pattern in `customers.spec.js`): send with a customer target (auth header taken from the secretRef); send to a plain URL; the switch blocks both sends; passing both `customerId` and `baseUrl` is an error; an HL7v2 NACK (`MSA|AE`) is `isError` and returns the ACK.

## 5. Validation

Focused: `src/lib/mcp/mcp.spec.js`. Final: `node scripts/test-summary.mjs`.

## 6. Acceptance criteria

- Sends go only where the arguments say. Secrets come only from secretRefs.
- `ENABLE_OUTBOUND_DELIVERY=false` blocks both send tools.
- The audit lines contain no message body.

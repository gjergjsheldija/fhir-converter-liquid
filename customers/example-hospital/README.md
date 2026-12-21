# Example University Hospital (`example-hospital`)

Reference per-customer profile demonstrating bidirectional HL7v2 <-> FHIR R4 conversion, secret resolution, and outbound delivery.

## Directory Layout

- `config.yaml` — Customer identifiers, HL7v2 MSH defaults, inbound authentication, and outbound FHIR / HL7v2 REST gateway targets. No plaintext credentials are stored in YAML; all secrets use `secretRef` URIs.
  - `directions` (optional) — `[inbound]`, `[outbound]`, or both. Missing means both, as in this reference customer. The MCP `convert` and `write_template` tools refuse a direction the customer does not declare.
- `input/` — Customer-specific `HL7v2 -> FHIR` Liquid overrides (falls back to built-in `Hl7v2` templates when `defaults.fallbackToBuiltin: true`).
  - `input/ADT_A01.liquid` — Minimal custom Patient + Encounter `Bundle` override using Example University Hospital identifier systems.
- `tests/` (optional) — Per-customer test cases, one folder per case: `tests/inbound/<case>/` holds `case.yaml` (template, optional timezone and description), `input.hl7`, `expected.json`; `tests/outbound/<case>/` holds `case.yaml`, `input.json`, `expected.hl7`. The MCP `add_test_case` tool stores the current output as `expected.*`; `run_tests` re-converts and diffs (Provenance generation time, MSH-7 and MSH-10 ignored).
- `output/` — Customer-specific `FHIR -> HL7v2` Liquid overrides (falls back to built-in `FhirToHl7v2` templates when `defaults.fallbackToBuiltin: true`).
  - `output/MDM_T02.liquid` — Custom `MDM^T02` discharge summary outbound template reading `customerContext`.

## Local Quickstart

Set the JSON secret bundle referenced by `config.yaml` in your environment:

```sh
export EXAMPLE_HOSPITAL_SECRETS='{
  "inboundApiKey": "local-dev-customer-key",
  "fhirBearerToken": "local-dev-fhir-token",
  "hl7v2GatewayApiKey": "local-dev-gateway-key"
}'
```

In production deployments, point `secretRef` fields in `config.yaml` at AWS Secrets Manager (`aws-sm://`), OpenBao / HashiCorp Vault KV v2 (`vault://`), Infisical (`infisical://`), or Kubernetes CSI mounted secret files (`file://`).

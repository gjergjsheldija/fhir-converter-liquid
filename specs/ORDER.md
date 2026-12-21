# Spec implementation order

Read `AGENTS.md` and the target folder's `00-order.md` before starting any spec. Implement **one numbered spec per change**.

## Completed historical baselines (do not re-implement)

- **Inline conversion plain JSON** (`1eee076`, 2026-11-16): `POST /api/v1/convert/:srcDataType` accepts plain `srcData`, `template`, and `templatesOverride` strings (no Base64).
- **AI template generation** (`46a9392` / `a8696f9`, 2026-11-17): `POST /api/v1/templategenerate`, `GET /api/v1/ai/providers`, browse routes, and FHIR send route.
- **Upstream v7.0 pin verification** (`specs/liquid-template-compat/03-pin-and-refresh-upstream-baseline.md`, `17231b1`): pinned to Microsoft FHIR Converter tag `v7.0`, commit `253307fe6063a42b024ef7dbeb6aae157f1c2f61` (`914` `.liquid` + `2` `.json` files in `src/templates/Hl7v2/`, `139` `.hl7` fixtures, `132` official expected JSON bundles).
- **Node 26 runtime migration** (`specs/runtime/01-migrate-to-node-26.md`, 2026-11-17): Node `>=26 <27`, mocha `12.0.3`, Docker `node:26-alpine`, CI matrix `[26]`. Host test baseline: `360 passing / 109 failing`, `npm run eslint` clean.
- **Web UI usability 01–16** (`specs/web-ui/usability/01` through `16`, commits `5211de8`..`c0f0e16` + spec 01 pane scroll): viewport-locked scrolling panes, wrapping, startup example, draggable/filterable sidebar, MSH-9 suggestion, button rows, unused-field legend, clear-on-failure, status/confirmations, dirty Save/Cmd-S, inline New template, split Settings, GitHub/Folder help, library filter autocomplete, Included partials panel, 13px coding font.

---

## Implementation queue (Phases 1–5 — ALL DONE as of 2026-11-18)

### Phase 1 — Runtime & test harness (`specs/runtime/00-order.md`) — Done
1. `specs/runtime/02-worker-pool-and-loader-cleanup.md` — **Done** (`e8cdb5e`)
- `specs/runtime/03-project-convert-cli.md` — **Done (2026-11-19)** — `node bin/convert.mjs --project <dir> --message <file> --template <name>` prints one converted resource (same path as `/api/v1/projects/convert`, site pack applied); `--check-goldens` compares every `tests/expected/*.json` and exits 1 naming the first differing case. `npm run convert:project -- …` forwards arguments.
- `specs/integrations/01-oie-hl7v2-channel.md` — **Done (2026-11-19)** — `integrations/oie/hl7v2-to-fhir.xml` OIE channel (TCP Listener source, HTTP Sender to `127.0.0.1:2019/api/v1/convert/hl7v2`) and `integrations/oie/README.md` with the MSH-10/MSA-2 ACK example. No TCP listener added to this server.

### Phase 2 — Sidebar, Includes popover, and Sample management (`specs/web-ui/usability/00-order.md`) — Done
2. `specs/web-ui/usability/17-collapse-files-pane.md` — **Done** (`5525eec`)
3. `specs/web-ui/usability/18-fold-samples-templates-and-partials.md` — **Done** (`672e70c`)
4. `specs/web-ui/usability/19-includes-popover-and-create-include.md` — **Done** (`f9b6d53`)
5. `specs/web-ui/usability/20-add-and-import-hl7v2-samples.md` — **Done** (`a072704`)

### Phase 3 — Color tokens, unified editor theme, and SVG icons (`specs/web-ui/theme/00-order.md`) — Done
6. `specs/web-ui/theme/01-color-tokens.md` — **Done** (`869901a`)
7. `specs/web-ui/theme/02-editor-theme.md` — **Done** (`af07140`)
8. `specs/web-ui/theme/03-theme-control.md` — **Done** (`43e4df6`)
9. `specs/web-ui/theme/04-icons.md` — **Done** (`0127da0`)

### Phase 4 — Syntax coloring, folding, beautifier, and Debugger (`specs/web-ui/editor/00-order.md`) — Done
10. `specs/web-ui/editor/01-syntax-coloring-hl7-liquid-json.md` — **Done** (`5d96194`)
11. `specs/web-ui/editor/02-liquid-code-folding.md` — **Done** (`a55a2a0`)
12. `specs/web-ui/editor/03-liquid-beautifier.md` — **Done** (`e42bc41`)
13. `specs/web-ui/editor/04-debug-trace-and-hover-values.md` — **Done**
14. `specs/web-ui/editor/05-bottom-debug-drawer.md` — **Done**
- `specs/web-ui/editor/06-expected-bundle-diff.md` — **Done (2026-11-19)** — Debug drawer **Expected diff** tab shows Bundle resources added, removed, and changed against the open project's `tests/expected/<sample basename>.json` (`bundleResourceDiff`; `readProjectFile` now allows that one path pattern).
- `specs/web-ui/editor/07-validate-against-fhir-server.md` — **Done (2026-11-19)** — **Validate** button posts the result to the Settings FHIR server at `{base}/$validate` via `POST /api/v1/fhir/validate` and lists OperationOutcome issues in a Debug drawer **Validation** tab; Convert never calls the server.
- `specs/web-ui/editor/08-conditional-send.md` — **Done (2026-11-19)** — Settings option **Match existing resources by identifier** (off by default) makes Send post one `transaction` with `If-None-Exist` on each entry's first identifier for `batch` or `collection` Bundles.

### Phase 5 — Local & GitHub conversion projects (`specs/web-ui/projects/00-order.md`) — Done
15. `specs/web-ui/projects/01-manifest.md` — **Done**
16. `specs/web-ui/projects/02-create-empty-hl7v2.md` — **Done**
17. `specs/web-ui/projects/03-create-baseline-hl7v2.md` — **Done**
18. `specs/web-ui/projects/04-create-empty-ccda.md` — **Done**
19. `specs/web-ui/projects/05-open-local-project.md` — **Done**
20. `specs/web-ui/projects/06-open-github-project.md` — **Done**
21. `specs/web-ui/projects/07-new-and-open-dialog.md` — **Done**
22. `specs/web-ui/projects/08-open-startup-case.md` — **Done**
23. `specs/web-ui/projects/09-convert-from-open-project.md` — **Done**
24. `specs/web-ui/projects/10-save-into-the-open-project.md` — **Done**
25. `specs/web-ui/projects/11-add-official-hl7v2-samples.md` — **Done**
26. `specs/web-ui/projects/12-site-pack.md` — **Done** (2026-11-19)

### C-CDA track (`specs/ccda/00-order.md`)

- `specs/ccda/01-convert-ccda.md` — **Done (2026-11-19)** — `make sync-ccda-templates` syncs the pinned Microsoft `Ccda` templates (822 files) into `src/templates/Ccda/`; `srcDataType: "ccda"` renders with `msg.ClinicalDocument` (xml2js model that mirrors `CcdaDataParser` + `DictionaryJsonConverter`: attributes without `@`, text on `_`); registered the pinned filters `to_json_string`, `to_array`, `match`, `get_first_ccda_sections_by_template_id`, `batch_render`, `gzip`, `sha1_hash`, `base64_encode`; a ccda-only local project converts with its `templates/Ccda` and falls back to the synced tree. The sample document converts to a Bundle through `CCD.liquid`.
- `specs/ccda/02-cda-message-coloring-and-parsed-tree.md` — **Done (2026-11-19)** — a C-CDA project converts from the page (`prepareProjectConversion` returns `srcDataType`, `POST /api/v1/projects/convert` passes it to the worker), the message editor uses the `xml` mode, and `debug=true` returns `debugInfo.parsedCcda` (`summarizeCcda`) for the **Parsed CDA** Debug tab with `msg.` copy paths.
- `specs/ccda/03-cda-debug-and-send.md` — **Done (2026-11-19)** — `ccdaHoverAt` (`src/lib/parsers/ccda/ccdaHover.js`, copied into `debug-hover.js`) shows the `msg.` path and value when hovering a C-CDA message; the editor hover now attaches through the wrapper element (it was never attached before, for HL7 too); the C-CDA AI prompt names `msg`; Expected diff, Validate, and Send work on a C-CDA result.

---

## Separate track — Microsoft v7.0 Liquid template compatibility

Keep compatibility changes strictly separate from Web UI commits (`AGENTS.md`):

- `specs/liquid-template-compat/07-align-generate-uuid-empty-input.md` — **Done (2026-11-19)** — Align `generate_uuid` empty/null handling with official Microsoft `v7.0` expected outputs.
- `specs/liquid-template-compat/08-classify-official-bundle-diffs.md` — **Done (2026-11-19)** — Classify every official HL7v2 case as pass/count/content (132 cases: 27 pass, 19 count, 86 content); `Device` is the dominant count family.
- `specs/liquid-template-compat/09-drop-extra-siu-device.md` — **Done (2026-11-19)** — Dropped the extra SIU `Device` (include path `AIG`: `{% evaluate %}` now shares the caller's scope like upstream `Evaluate.cs`); classification is now 27 pass, 5 count, 100 content.
- `specs/liquid-template-compat/10-drop-extra-oul-diagnostic-report.md` — **Done (2026-11-19)** — Dropped the extra `OUL_R23` `DiagnosticReport` (include variable `diagnosticId`: a doubled comma in `{% include … REF: x,, ID: diagnosticId %}` made LiquidJS drop `ID`; DotLiquid ignores it, so repeated tag-argument commas are now collapsed); classification is now 29 pass, 2 count, 101 content (`ADT-A08-01.hl7` also moved from count to content).
- `specs/liquid-template-compat/11-drop-extra-orm-medication-request.md` — **Done (2026-11-19)** — Dropped the extra `ORM_O01` `MedicationRequest` (include `Resource/MedicationRequest` at `ORM_O01.liquid` line 773: variable `medicationRequestID` is empty in case-sensitive LiquidJS but resolves to `medicationRequestId` in DotLiquid, so `normalizeVariableNameTypos` maps it); classification is now 29 pass, 1 count, 102 content (`ORM-O01-06.hl7` moved from count to content; only `ORM-O01-03` Account −1 remains a count row).
- `specs/liquid-template-compat/12-emit-missing-orm-account.md` — **Done (2026-11-19)** — Emitted the missing `ORM_O01` `Account` (include `BLG`, `ORM_O01.liquid` line 978: `ID: AccountId_BLG` vs `accountId_BLG` from `{% evaluate %}`; DotLiquid variable lookup is case-insensitive, LiquidJS left `ID` empty so both BLG Accounts merged into one id-less Account; `normalizeVariableNameTypos` maps it); classification is now 29 pass, 0 count, 103 content (`ORM-O01-03.hl7` moved from count to content).
- `specs/liquid-template-compat/13-classify-content-diffs.md` — **Done (2026-11-19)** — Added field-level `contentDelta` signatures (resource key plus differing dot paths) to every content row in `classification.json`; no conversion change, summary stays 132 cases: 29 pass, 0 count, 103 content.
- `specs/liquid-template-compat/14-align-condition-asserted-date.md` — **Blocked (2026-11-19)** — Not implemented: the `+05:30` expected offsets are the same instant as the emitted source offset and other fixtures keep the source offset; `compareContent` already treats them as equal.
- `specs/liquid-template-compat/15-ignore-same-instant-in-content-signatures.md` — **Done (2026-11-19)** — `contentDelta` ignores same-instant dateTime pairs; summary stays 132 cases: 29 pass, 0 count, 103 content; the new top signature is `costToBeneficiary.1` (33 cases).
- `specs/liquid-template-compat/16-drop-extra-coverage-cost.md` — **Done (2026-11-19)** — Dropped the extra `Coverage.costToBeneficiary[1]`: the second `Resource/Coverage` render (`ADT_A01.liquid` line 695, `IN2` include) ran `DataType/_IDCoding` with `ID` bound to the Coverage id string, and LiquidJS read `ID.3` as a character (DotLiquid returns nil), so a bare `CodeSystem/` coding was emitted and the merger kept it as index 1; numeric keys on strings now read as nil (`stringIndexAccess.js`). Classification is now 31 pass, 0 count, 101 content.
- `specs/liquid-template-compat/17-align-patient-citizenship-text.md` — **Done (2026-11-19)** — Dropped the missing Patient `patient-citizenship` text: `_PatientCitizenship.liquid` tests `CWE_5_doubleDash == null` where `CWE_5_doubleDash = citizen.5.Value | append: '--'`; with CWE_2 = `United States of America` and CWE_5/CWE_11 nil, DotLiquid `Append` returns null for a nil input (so the first branch emits `text` = CWE_2), while LiquidJS's built-in `append` returned `--`, so no branch matched and `text` was omitted. Actual `valueCodeableConcept.text` (ADT-A01-01 Patient 9e909e52-61a1-be50-1878-a12ef8c36346, extension 7): absent; expected: `United States of America`. Registered a DotLiquid-compatible `append` helper (`filters/append.js`: nil input stays nil). Classification is now 93 pass, 0 count, 39 content (all 43 cases no longer list the path; the 20 `extension.5` cases also cleared; 62 content cases became pass, none regressed).
- `specs/liquid-template-compat/18-align-siu-appointment-participant.md` — **Done (2026-11-19)** — Aligned the SIU Appointment device participant: `Resource/_Appointment.liquid` line 191 reads `device_ID_AIG_3` but line 3 assigns `device_Id_AIG_3` via `{% evaluate %}`; case-sensitive LiquidJS rendered an empty id, DotLiquid resolves it case-insensitively. Actual `participant[1].actor.reference`: `Device/`; expected: `Device/0434a8f4-6ef0-5dc7-d1a1-91ad4b080b00`. `normalizeVariableNameTypos` maps `device_ID_AIG_3` → `device_Id_AIG_3`. Classification stays 93 pass, 0 count, 39 content; the 14 SIU cases no longer list `participant.1.actor.reference` (new top signatures: `status` 8, `supportingInformation.1.reference` 6).
- `specs/liquid-template-compat/19-align-siu-appointment-status.md` — **Done (2026-11-19)** — Aligned the SIU Appointment status: `SIU_S15` (and `S16`/`S17`/`S26`) include `Resource/Appointment` with a numeric `type_sch: 15`, and `_Appointment.liquid` tests `type_sch == "15"`; DotLiquid converts the right operand to the left type, LiquidJS `===` did not. Actual `status`: absent; expected: `cancelled`. `dotLiquidEquality.js` makes `==`/`!=` compare number and string after conversion. Classification is now 96 pass, 0 count, 36 content (the 8 cases no longer list `status`; 3 more cases became pass).
- `specs/liquid-template-compat/20-align-siu-supporting-information.md` — **Done (2026-11-19)** — Aligned SIU Appointment `supportingInformation`: the SCH render emits `[36effb10…, 36effb10…, f3c93626…]` (matches upstream), but `resourceMerger.js` ran every merged array through `uniq`, so the first render's own duplicate dropped; Newtonsoft `MergeArrayHandling.Union` (upstream `PostProcessor.cs`) keeps the target array as-is and appends only new source items. Actual `[1].reference` was `PractitionerRole/f3c93626-c639-1507-76f0-945d762c11a8`, expected `PractitionerRole/36effb10-f605-f388-c06c-90d22b315bd0`. Classification is now 110 pass, 0 count, 22 content (all 14 SIU cases pass, `supportingInformation.2` also cleared, 14 cases moved to pass, none regressed).
- `specs/liquid-template-compat/21-align-medication-patient-instruction.md` — **Done (2026-11-19)** — Aligned MedicationRequest `dosageInstruction[0].patientInstruction`: templates capture `{% capture textString %}` (`_MedicationRequest.liquid` lines 170/178/298/308/317) then read `textstring`; DotLiquid lookup is case-insensitive, case-sensitive LiquidJS read empty. ORM-O01-06 actual `patientInstruction` was empty, expected `1 tablet by oral route 2 times daily.`; `textString` = that sentence, `textstring` = empty. `normalizeVariableNameTypos` maps `textstring` → `textString` only in content that defines `textString` and never `textstring` (other templates use `textstring` as their own variable). Classification is now 117 pass, 0 count, 15 content (7 cases moved to pass, `dosageInstruction.0.text` also cleared, none regressed).
- `specs/liquid-template-compat/22-align-provenance-narrative.md` — **Blocked (2026-11-19)** — Not implemented: the 5 cases whose first content path is `text.div` are Provenance narratives that match the expected div character for character except the `Resource bundle generated on <instant> using Microsoft FHIR Converter.` instant. `_Provenance.liquid` assigns it from `"" | now` (the current UTC instant); the actual div carries the run-time instant (e.g. `2026-11-19T13:08:14.473Z`), and the five expected instants are five different values from the fixture-generation run on 2022-03-28: `MDHHS-OML-O21-2` `2022-03-28T08:56:42.431Z`, `REF-I12-01` `2022-03-28T09:49:49.173Z`, `REF-I12-02` `2022-03-28T09:50:33.43Z`, `REF-I14-01` `2022-03-28T09:51:27.48Z`, `REF-I14-02` `2022-03-28T09:52:28.155Z`. No engine change; classification stays 117 pass, 0 count, 15 content.
- `specs/liquid-template-compat/23-align-practitioner-role-practitioner.md` — **Done (2026-11-19)** — Aligned PractitionerRole `practitioner`: Specimen collector includes pass `collection_collector_practitioner: practitionerId_obr_10` (e.g. `MDM_T02.liquid` line 397, `ORU_R01.liquid` line 929) but the id is assigned as `practitionerId_OBR_10`; DotLiquid lookup is case-insensitive, case-sensitive LiquidJS passed nothing. Actual `practitioner` (MDM-T02-03 PractitionerRole `9f64bd3b-d5e9-678b-2f14-b0d756a4e7f1`) was absent, expected `Practitioner/ae62dffe-1a0f-c68b-e7a3-e33cfce7761e`; `requestor_practitioner1` is nil there (OBR.16 empty). `normalizeVariableNameTypos` maps `practitionerId_obr_10` → `practitionerId_OBR_10`. Classification is now 120 pass, 0 count, 12 content (3 cases moved to pass, none regressed).
- `specs/liquid-template-compat/24-align-dft-encounter-account.md` — **Done (2026-11-19)** — Aligned DFT_P11 Encounter `account[1]`: `Resource/_Encounter.liquid` reads `AccountId`, root templates pass `AccountId:accountId` only to the main Encounter include; the DG1 Encounter includes of the same id (`DFT_P11.liquid` lines 935, 1732) pass none, and DotLiquid's case-insensitive lookup resolves `AccountId` to the caller's `accountId`. Traced at DFT-P11-01 (Encounter `4b192760-03d2-aec4-b0a6-fde323912e1e`): `accountId` = `4ad7c7d0-…` at lines 489/935 and `72ed164a-…` at line 1732 (mainList 1). Actual `account` was `[Account/4ad7c7d0-…]`; expected adds `[1]` = `Account/72ed164a-0115-37a3-6648-6eb0d0624048`. `normalizeVariableNameTypos` maps `AccountId` → `accountId`. Classification is now 122 pass, 0 count, 10 content (DFT-P11-01/02 pass, none regressed).
- `specs/liquid-template-compat/25-align-vxu-immunization-encounter.md` — **Done (2026-11-19)** — Aligned VXU_V04 Immunization `encounter`: the messages have no PV1, so `encounterId` (`VXU_V04.liquid` line 295, inside the `{% if firstSegments.PV1 %}` block at line 179) is nil; `Immunization_encounterId = encounterId | prepend: 'Encounter/'` (line 690) gave `Encounter/` in LiquidJS, while DotLiquid `Prepend` returns null for a nil input so `encounter.reference` renders empty and the property is dropped. Actual (IZ_1_1.1_Admin_Child_Max_Message Immunization `9d7483ec-3273-a9d9-0d6c-da4895472607`): `encounter` = `{"reference":"Encounter/"}`; expected: no `encounter`. Registered a DotLiquid-compatible `prepend` helper (`filters/prepend.js`). Classification is now 125 pass, 0 count, 7 content (IZ_1_1, VXU, MDHHS-OML-O21-2 now pass; `ORU-R01-01` lost its `ChargeItem.account` and `DiagnosticReport.performer` deltas; none regressed).
- `specs/liquid-template-compat/26-align-ref-service-request-performer.md` — **Done (2026-11-19)** — Aligned REF_I12/REF_I14 ServiceRequest `performer`: the PRD loop (`REF_I12.liquid`/`REF_I14.liquid` line 150) passes `REF_prac:` but `_ServiceRequest.liquid` lines 324-346 read `REF_Prac`; DotLiquid lookup is case-insensitive. Actual `performer[2]`: absent; expected: `PractitionerRole/51be9b51-6b32-13cf-3375-c6e493fccca1` (ServiceRequest `7b0b2ae9…`, REF-I12-01); `requester` also cleared. `normalizeVariableNameTypos` maps `REF_prac` → `REF_Prac`. Classification is now 129 pass, 0 count, 3 content (the 4 REF cases pass).
- `specs/liquid-template-compat/27-align-adt-a60-allergy-meta.md` — **Done (2026-11-19)** — Aligned ADT_A60 AllergyIntolerance `meta`: `Resource/_AllergyIntolerance.liquid` line 194 reads `IAM.26.value` but the parsed field exposes `.Value`; DotLiquid resolves member names case-insensitively, case-sensitive LiquidJS rendered an empty `lastUpdated`, so the JSON processor dropped `meta`. `IAM.26` = `202010151600+0215`. Actual `meta.lastUpdated` (ADT-A60-01 AllergyIntolerance `373c1fcc-c86b-470a-6469-b7642c16262d`): absent; expected: `2020-10-15T19:15:00+05:30`. `hl7v2FieldModel.js` now exposes a non-enumerable `value` alias of `Value` on segment/field/repeat/component objects (also used by `Resource/_ClaimResponse.liquid` line 41 `AUT.29.value`). Actual is now `2020-10-15T16:00:00+02:15`, the same instant as expected (13:45:00Z), so `meta` no longer differs. Classification is now 131 pass, 0 count, 1 content (ADT-A60-01/02 pass; only `ORU-R01-01` remains).
- `specs/liquid-template-compat/28-align-oru-practitioner-role-code.md` — **Done (2026-11-19)** — Aligned ORU_R01 PractitionerRole `code`/`location`/`period`: `ORU_R01.liquid` lines 897/908 (and 8 other templates) include `Resource/PractitionerRole` with `OBR_34: OBR_34` / `OBR_35: OBR_35`, but the loop variables are `obr_34`/`obr_35`; the render saw `OBR_34` = nil, so `_PractitionerRole.liquid` lines 19-45 never emitted the code. DotLiquid lookup is case-insensitive. Actual `code` (ORU-R01-01 PractitionerRole `6f4104a9-6928-bcaf-7719-2fb47f0c2df5`): absent; expected: `TN` / `Technician` / `http://terminology.hl7.org/CodeSystem/v2-0443` (`f035eb01…`: `TR` / `Transcriptionist`). `normalizeVariableNameTypos` rewrites only the argument value (`OBR_34: OBR_34` → `OBR_34: obr_34`). `location` and `period` cleared too. Classification is now 132 pass, 0 count, 0 content (`ORU-R01-01.hl7` passes; none regressed).
- `specs/liquid-template-compat/HANDOFF.md` — Historical triage notes for the remaining engine/template-drift cases.

---

## Next queue — analysis leftovers (`specs/gap/00-order.md`)

Not started. One spec per change. Specs 14 and 22 stay blocked and are not in this queue. Patient matching, FHIR-to-v2, and a TCP listener in this process are out of scope.

- `specs/gap/01-ig-coverage-score.md` — **Done (2026-11-20)** — Score one generated field-map ConceptMap against an IG ConceptMap the user loads. No IG package is vendored.
- `specs/gap/02-validate-with-profile.md` — **Done (2026-11-20)** — Optional profile canonical URL on the existing `{base}/$validate` call. No embedded HL7 validator.
- `specs/gap/03-unmapped-code-queue.md` — **Done (2026-11-20)** — List Codings the site pack did not rewrite. The list stays outside the FHIR resource.
- `specs/gap/04-result-lineage.md` — **Done (2026-11-20)** — A click in the FHIR result names the include and source path recorded while debug is on.
- `specs/gap/05-declared-segment-list.md` — **Done (2026-11-20)** — A project `structures/segments.txt` reports segment ids the message used that are not on the list. Conversion still succeeds.
- `specs/gap/06-failure-log.md` — **Done (2026-11-20)** — Failed conversions are listed with template name, error, and MSH-10. The raw message is not stored. No replay.
- `specs/gap/07-convert-api-key-and-audit.md` — **Done (2026-11-20)** — `CONVERT_API_KEY`, when set, requires a Bearer token. An audit line records status, template, and MSH-10.
- `specs/gap/08-conditional-update.md` — **Done (2026-11-20)** — A second Settings option sends one transaction of conditional PUTs. It cannot be combined with conditional create. No out-of-order guard.
- `specs/gap/09-oie-archive-msh10.md` — **Blocked (2026-11-20)** — The channel XML has no MSH-10 expression. The only variable is `${message.encodedData}`. The ACK is README text, not a mapping. Do not invent a File Writer name.
- `specs/gap/10-ccda-expected-outputs.md` — **Blocked (2026-11-20)** — Upstream `v7.0` has 22 C-CDA expected files under `TestData/Expected/Ccda/`. This engine's output differs from all 22 in content, and a template edit is not allowed. Nothing was synced. See the spec's Evidence and Open decision.

---

## R2 Boundary track (`specs/r2-boundary/00-order.md`)

- `specs/r2-boundary/01-mapper-to-r2-contract.md` — **Done (2026-11-27)** — Documented the mapper-to-R2 HTTP/FHIR bundle contract in `docs/r2-contract/mapper-to-r2.md`, separating verified current code behavior from the proposed R2 bundle API contract. No code changes.
- `specs/r2-boundary/02-typed-openapi-for-customer-routes.md` — **Done (2026-11-27)** — Exported typed OpenAPI 3.0.3 (`docs/r2-contract/openapi.json`) via `npm run openapi:export` scoped to customer inbound/outbound + `/healthz` + `/readyz`; updated `sendCustomerError` to return FHIR `OperationOutcome`; documented `422`/FHIR-target `502`/`504` gaps.
- `specs/r2-boundary/03-first-case-examples.md` — **Done (2026-11-27)** — Generated 6 synthetic first-case examples under `docs/r2-contract/examples/` via `scripts/build-r2-examples.mjs` (`npm run examples:build`) with zero-drift test `src/lib/customers/r2Examples.spec.js`.
- `specs/r2-boundary/04-identifier-conventions.md` — **Done (2026-11-27)** — Documented identifier systems, `CX-4` mapping, `identifiers.json` site-pack rules, uniqueness scope, `requireCorrelationIds` asymmetry, and onboarding checklist in `docs/r2-contract/identifiers.md`. No code changes.
- `specs/r2-boundary/05-sequence-diagrams.md` — **Done (2026-11-27)** — Added top-level ownership overview and 5 Mermaid sequence diagrams (success, duplicate, rejected, R2 unavailable, outbound) in `docs/r2-contract/flows.md`. No code changes.
- `specs/r2-boundary/06-examples-as-sent-to-r2.md` — **Done (2026-11-27)** — Conditional-update `sent.json` per example, minimal Patient/Encounter/DocumentReference customer templates (shared `R2/` partials), PDF in `DocumentReference.content`, inbound `422` for missing `MSH-10`/`PID-3`/`PV1-19`/`TXA-12`, new `07-missing-identifier`.

---

## MCP track (`specs/mcp/00-order.md`)

- `specs/mcp/01-mount-mcp-read-and-convert.md` — **Done (2026-12-21)** — `/mcp` (Streamable HTTP) on the Studio app with a fail-closed gate, bearer key, and Host/Origin check; read-only customer and template tools plus `convert` in both directions.
- `specs/mcp/02-create-and-edit-customers.md` — **Done (2026-12-21)** — `create_customer` (directions, empty/baseline), `update_customer_config` (secretRefs only), `write_template`.
- `specs/mcp/03-per-customer-test-cases.md` — **Done (2026-12-21)** — `customers/<id>/tests/{inbound,outbound}/<case>/`; `add_test_case` stores current output, `run_tests` diffs.
- `specs/mcp/04-validate-and-send.md` — **Done (2026-12-21)** — `validate_fhir`, `fhir_send`, `hl7v2_send` (customer target or any URL), honouring `ENABLE_OUTBOUND_DELIVERY`.

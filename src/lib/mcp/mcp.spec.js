import assert from "assert";
import express from "express";
import {mkdir, mkdtemp, rm, writeFile} from "fs/promises";
import os from "os";
import path from "path";
import supertest from "supertest";
import {Client, StreamableHTTPClientTransport} from "@modelcontextprotocol/client";
import {CUSTOMERS_LOCATION} from "../constants/constants.js";
import {createSecretResolver} from "../vault/secretResolver.js";
import {convertInlineHl7v2} from "../workers/worker.js";
import {createAuthMiddlewares} from "../../middleware/headlessAndAuth.js";
import registerMcpRoute from "./mcp.js";

const KEY = "mcp-test-key";
const SAMPLE_ADT =
    "MSH|^~\\&|KIS|EXHOSP|FHIR_CONV|EXHOSP|20261126103000||ADT^A01^ADT_A01|MSG-ADT-101|P|2.5.1\r" +
    "EVN|A01|20261126103000\r" +
    "PID|1||MRN-778899^^^EXHOSP^MR||SCHMIDT^CLARA||19920315|F\r" +
    "PV1|1|IMP|WARD-3^12^A||||||||||||||||VISIT-5501^^^EXHOSP^VN\r";
const DISCHARGE_BUNDLE = {
    resourceType: "Bundle",
    id: "OUT-CTRL-77",
    type: "document",
    entry: [
        {resource: {resourceType: "Composition", id: "comp-77", status: "final", title: "Discharge Letter"}},
        {resource: {
            resourceType: "Patient", id: "pat-77",
            identifier: [{system: "https://fhir.example-hospital.org/sid/mrn", value: "MRN-778899"}],
            name: [{family: "SCHMIDT", given: ["CLARA"]}]
        }},
        {resource: {
            resourceType: "Encounter", id: "enc-77", status: "finished",
            identifier: [{system: "https://fhir.example-hospital.org/sid/visit-number", value: "VISIT-5501"}]
        }}
    ]
};

function buildApp(customersRoot = CUSTOMERS_LOCATION, extra = {}) {
    const app = express();
    app.use(express.json());
    const {requireApiKey} = createAuthMiddlewares({auditConvert: () => {}});
    registerMcpRoute(app, {
        workerPool: {exec: (task) => convertInlineHl7v2(task).catch((rej) => rej)}, // like WorkerPool: errors resolve
        recorder: null,
        requireApiKey,
        customersRoot,
        ...extra
    });
    return app;
}

const INIT = {jsonrpc: "2.0", id: 1, method: "tools/list", params: {}};

describe("MCP endpoint (/mcp)", function () {
    const saved = {};

    beforeEach(function () {
        for (const k of ["MCP_ENABLED", "CONVERT_API_KEY", "MCP_ALLOWED_HOSTS"]) {
            saved[k] = process.env[k];
        }
        process.env.MCP_ENABLED = "true";
        process.env.CONVERT_API_KEY = KEY;
        delete process.env.MCP_ALLOWED_HOSTS;
    });

    afterEach(function () {
        for (const [k, v] of Object.entries(saved)) {
            if (v === undefined) {
                delete process.env[k];
            } else {
                process.env[k] = v;
            }
        }
    });

    describe("gate", function () {
        it("returns 404 when MCP_ENABLED is unset", async function () {
            delete process.env.MCP_ENABLED;
            await supertest(buildApp()).post("/mcp").set("Authorization", `Bearer ${KEY}`).send(INIT).expect(404);
        });

        it("returns 404 when CONVERT_API_KEY is empty, even with MCP_ENABLED", async function () {
            process.env.CONVERT_API_KEY = "";
            await supertest(buildApp()).post("/mcp").send(INIT).expect(404);
        });

        it("returns 401 for a wrong key", async function () {
            await supertest(buildApp()).post("/mcp").set("Authorization", "Bearer nope").send(INIT).expect(401);
        });

        it("returns 403 for a disallowed Origin", async function () {
            await supertest(buildApp())
                .post("/mcp")
                .set("Authorization", `Bearer ${KEY}`)
                .set("Origin", "https://evil.example")
                .send(INIT)
                .expect(403);
        });
    });

    describe("tools", function () {
        let server;
        let client;
        let tempRoot;

        before(async function () {
            // A customer that would auto-deliver to an unreachable FHIR server: convert must not try.
            tempRoot = await mkdtemp(path.join(os.tmpdir(), "mcp-spec-"));
            await mkdir(path.join(tempRoot, "auto-deliver"));
            await writeFile(path.join(tempRoot, "auto-deliver", "config.yaml"), [
                "customerId: auto-deliver",
                "name: Auto Deliver",
                "hl7v2:",
                "  requireCorrelationIds: false",
                "targets:",
                "  fhirServer:",
                "    baseUrl: http://127.0.0.1:9/fhir",
                "defaults:",
                "  fallbackToBuiltin: true",
                "  autoDeliverInbound: true",
                ""
            ].join("\n"));
            await mkdir(path.join(tempRoot, "auto-deliver", "input"));
            await writeFile(path.join(tempRoot, "auto-deliver", "input", "BROKEN.liquid"), "{% include 'Does/Not/Exist' %}");
        });

        after(async function () {
            await rm(tempRoot, {recursive: true, force: true});
        });

        const connect = async (root) => {
            server = buildApp(root).listen(0, "127.0.0.1");
            await new Promise((r) => server.once("listening", r));
            const url = new URL(`http://127.0.0.1:${server.address().port}/mcp`);
            client = new Client({name: "mcp-spec", version: "1.0.0"});
            await client.connect(new StreamableHTTPClientTransport(url, {
                requestInit: {headers: {Authorization: `Bearer ${KEY}`}}
            }));
        };

        beforeEach(async function () {
            await connect(CUSTOMERS_LOCATION);
        });

        afterEach(async function () {
            await client.close();
            await new Promise((r) => server.close(r));
        });

        const call = (name, args = {}) => client.callTool({name, arguments: args});
        const parse = (res) => JSON.parse(res.content[0].text);

        it("lists the tools, with read-only hints on the read tools", async function () {
            const {tools} = await client.listTools();
            assert.deepStrictEqual(tools.map((t) => t.name).sort(), [
                "add_test_case", "convert", "create_customer", "fhir_send", "get_customer", "hl7v2_send", "list_customers",
                "list_filters", "list_templates", "list_test_cases", "read_template", "run_tests", "update_customer_config",
                "validate_fhir", "write_template"
            ]);
            const readOnly = tools.filter((t) => t.annotations && t.annotations.readOnlyHint === true).map((t) => t.name).sort();
            assert.deepStrictEqual(readOnly, [
                "convert", "get_customer", "list_customers", "list_filters", "list_templates", "list_test_cases",
                "read_template", "run_tests", "validate_fhir"
            ]);
            const openWorld = tools.filter((t) => t.annotations && t.annotations.openWorldHint === true).map((t) => t.name).sort();
            assert.deepStrictEqual(openWorld, ["fhir_send", "hl7v2_send", "validate_fhir"]);
        });

        it("lists example-hospital with secrets redacted", async function () {
            const customers = parse(await call("list_customers"));
            const hospital = customers.find((c) => c.customerId === "example-hospital");
            assert.ok(hospital);
            assert.strictEqual(hospital.customerDir, undefined);
        });

        it("lists customer and built-in templates, and reads both kinds", async function () {
            const lists = parse(await call("list_templates", {customerId: "example-hospital", direction: "inbound"}));
            assert.ok(lists.customer.includes("ADT_A01.liquid"));
            assert.ok(lists.builtin.includes("ADT_A01.liquid"));
            const own = parse(await call("read_template", {customerId: "example-hospital", direction: "inbound", name: "ADT_A01"}));
            assert.strictEqual(own.source, "customer");
            const builtin = parse(await call("read_template", {customerId: "example-hospital", direction: "inbound", name: "ORU_R01"}));
            assert.strictEqual(builtin.source, "builtin");
        });

        it("lists Liquid filters", async function () {
            const filters = parse(await call("list_filters"));
            assert.ok(filters.length > 0 && filters.every((f) => typeof f.name === "string"));
        });

        it("converts inbound HL7v2 to a FHIR Bundle", async function () {
            const res = await call("convert", {customerId: "example-hospital", direction: "inbound", template: "ADT_A01", data: SAMPLE_ADT});
            assert.ok(!res.isError, res.content[0].text);
            const bundle = parse(res);
            assert.strictEqual(bundle.resourceType, "Bundle");
            assert.strictEqual(bundle.entry[0].resource.resourceType, "Patient");
        });

        it("converts outbound FHIR to HL7v2", async function () {
            const res = await call("convert", {
                customerId: "example-hospital", direction: "outbound", template: "MDM_T02", data: JSON.stringify(DISCHARGE_BUNDLE)
            });
            assert.ok(!res.isError, res.content[0].text);
            assert.ok(parse(res).startsWith("MSH|"));
        });

        it("never delivers, even when the customer auto-delivers", async function () {
            await client.close();
            await new Promise((r) => server.close(r));
            await connect(tempRoot);
            const res = await call("convert", {customerId: "auto-deliver", direction: "inbound", template: "ADT_A01", data: SAMPLE_ADT});
            assert.ok(!res.isError, res.content[0].text);
            assert.strictEqual(parse(res).resourceType, "Bundle");
        });

        it("returns isError when the template fails to render", async function () {
            await client.close();
            await new Promise((r) => server.close(r));
            await connect(tempRoot);
            const res = await call("convert", {customerId: "auto-deliver", direction: "inbound", template: "BROKEN", data: SAMPLE_ADT});
            assert.strictEqual(res.isError, true, res.content[0].text);
        });

        it("returns isError for an unknown template or customer", async function () {
            const badTemplate = await call("convert", {customerId: "example-hospital", direction: "inbound", template: "NOPE_X99", data: SAMPLE_ADT});
            assert.strictEqual(badTemplate.isError, true);
            const badCustomer = await call("get_customer", {customerId: "no-such-customer"});
            assert.strictEqual(badCustomer.isError, true);
        });
    });

    describe("customer authoring", function () {
        const SIMPLE_TEMPLATE =
            "{% assign s = hl7v2Data | get_first_segments: 'PID' -%}\n" +
            "{\"resourceType\": \"Bundle\", \"type\": \"batch\", \"entry\": [" +
            "{\"resource\": {\"resourceType\": \"Patient\", \"id\": \"{{ s.PID.3.1.Value }}\"}}]}";
        let server;
        let client;
        let root;

        beforeEach(async function () {
            root = await mkdtemp(path.join(os.tmpdir(), "mcp-authoring-"));
            server = buildApp(root).listen(0, "127.0.0.1");
            await new Promise((r) => server.once("listening", r));
            client = new Client({name: "mcp-spec", version: "1.0.0"});
            await client.connect(new StreamableHTTPClientTransport(
                new URL(`http://127.0.0.1:${server.address().port}/mcp`),
                {requestInit: {headers: {Authorization: `Bearer ${KEY}`}}}
            ));
        });

        afterEach(async function () {
            await client.close();
            await new Promise((r) => server.close(r));
            await rm(root, {recursive: true, force: true});
        });

        const call = (name, args = {}) => client.callTool({name, arguments: args});
        const ok = (res) => {
            assert.ok(!res.isError, res.content[0].text);
            return JSON.parse(res.content[0].text);
        };

        it("creates an inbound-only empty customer that converts with its own template only", async function () {
            const created = ok(await call("create_customer",
                {customerId: "clinic-a", name: "Clinic A", directions: ["inbound"], startingPoint: "empty"}));
            assert.deepStrictEqual(created.directions, ["inbound"]);
            assert.strictEqual(created.defaults.fallbackToBuiltin, false);

            const noOwnTemplate = await call("convert", {customerId: "clinic-a", direction: "inbound", template: "ADT_A01", data: SAMPLE_ADT});
            assert.match(noOwnTemplate.content[0].text, /not found/);

            ok(await call("write_template", {customerId: "clinic-a", direction: "inbound", name: "Simple", content: SIMPLE_TEMPLATE}));
            const bundle = ok(await call("convert", {customerId: "clinic-a", direction: "inbound", template: "Simple", data: SAMPLE_ADT}));
            assert.strictEqual(bundle.entry[0].resource.id, "MRN-778899");

            const outbound = await call("convert", {customerId: "clinic-a", direction: "outbound", template: "MDM_T02", data: "{}"});
            assert.match(outbound.content[0].text, /does not declare the outbound/);
            const outboundWrite = await call("write_template", {customerId: "clinic-a", direction: "outbound", name: "X", content: ""});
            assert.match(outboundWrite.content[0].text, /does not declare the outbound/);
        });

        it("creates a baseline customer that converts with the built-in templates", async function () {
            const created = ok(await call("create_customer", {customerId: "clinic-b", name: "Clinic B", startingPoint: "baseline"}));
            assert.deepStrictEqual(created.directions, ["inbound", "outbound"]);
            const bundle = ok(await call("convert", {customerId: "clinic-b", direction: "inbound", template: "ADT_A01", data: SAMPLE_ADT}));
            assert.strictEqual(bundle.resourceType, "Bundle");
        });

        it("refuses an existing customer, plaintext secrets, customerId changes, and path escapes", async function () {
            ok(await call("create_customer", {customerId: "clinic-c", name: "Clinic C", startingPoint: "baseline"}));
            assert.match((await call("create_customer", {customerId: "clinic-c", name: "Again", startingPoint: "empty"})).content[0].text, /already exists/);

            const plaintext = await call("update_customer_config", {customerId: "clinic-c", patch: {
                targets: {fhirServer: {baseUrl: "https://fhir.example.org/r4", auth: {type: "bearer", token: "plain"}}}
            }});
            assert.match(plaintext.content[0].text, /auth\.token is not allowed/);
            assert.match((await call("update_customer_config", {customerId: "clinic-c", patch: {customerId: "other"}})).content[0].text, /cannot be changed/);

            const updated = ok(await call("update_customer_config", {customerId: "clinic-c", patch: {
                hl7v2: {sendingFacility: "CLC"},
                targets: {fhirServer: {baseUrl: "https://fhir.example.org/r4", auth: {type: "bearer", secretRef: "env://CLINIC_C#token"}}}
            }}));
            assert.strictEqual(updated.hl7v2.sendingFacility, "CLC");
            assert.strictEqual(updated.targets.fhirServer.baseUrl, "https://fhir.example.org/r4");

            for (const name of ["../escape", "/abs", "a/../../b"]) {
                const res = await call("write_template", {customerId: "clinic-c", direction: "inbound", name, content: "x"});
                assert.match(res.content[0].text, /Invalid template name|escapes/, name);
            }
        });

        it("stores test cases, passes them unchanged, and reports a diff after a template change", async function () {
            ok(await call("create_customer", {customerId: "clinic-t", name: "Clinic T", startingPoint: "baseline"}));
            const inbound = ok(await call("add_test_case", {
                customerId: "clinic-t", direction: "inbound", case: "adt-a01", template: "ADT_A01", data: SAMPLE_ADT
            }));
            assert.strictEqual(inbound.expected.resourceType, "Bundle");
            ok(await call("add_test_case", {
                customerId: "clinic-t", direction: "outbound", case: "mdm-t02", template: "MDM_T02", data: JSON.stringify(DISCHARGE_BUNDLE)
            }));
            const duplicate = await call("add_test_case", {
                customerId: "clinic-t", direction: "inbound", case: "adt-a01", template: "ADT_A01", data: SAMPLE_ADT
            });
            assert.match(duplicate.content[0].text, /already exists/);

            const cases = ok(await call("list_test_cases", {customerId: "clinic-t"}));
            assert.deepStrictEqual(cases.map((c) => `${c.direction}/${c.case}`), ["inbound/adt-a01", "outbound/mdm-t02"]);

            // Wait so the built-in templates' generation time and MSH-7 differ from the stored output.
            await new Promise((r) => setTimeout(r, 1100));
            const green = ok(await call("run_tests", {customerId: "clinic-t"}));
            assert.deepStrictEqual({passed: green.passed, failed: green.failed}, {passed: 2, failed: 0}, JSON.stringify(green));

            ok(await call("write_template", {customerId: "clinic-t", direction: "inbound", name: "ADT_A01", content: SIMPLE_TEMPLATE}));
            const red = ok(await call("run_tests", {customerId: "clinic-t", direction: "inbound"}));
            assert.strictEqual(red.failed, 1);
            assert.ok(red.results[0].diff.removed.length > 0, JSON.stringify(red.results[0].diff));
        });
    });

    describe("validate and send", function () {
        const PATIENT = {resourceType: "Patient", id: "p1", identifier: [{system: "urn:mrn", value: "MRN-1"}]};
        const ADT_OUT = "MSH|^~\\&|FHIR_CONVERTER|EXHOSP|KIS|EXHOSP|20261221120000||ADT^A08|CTRL-42|P|2.5.1\rPID|1||MRN-1";
        let server;
        let client;
        let calls;
        let audits;
        let reply;

        const header = (init, name) => {
            const found = Object.entries(init.headers || {}).find(([k]) => k.toLowerCase() === name.toLowerCase());
            return found ? found[1] : undefined;
        };

        beforeEach(async function () {
            calls = [];
            audits = [];
            reply = {status: 200, body: JSON.stringify({resourceType: "OperationOutcome", issue: []})};
            const fetchImpl = async (url, init) => {
                calls.push({url: String(url), init});
                return {ok: reply.status < 400, status: reply.status, text: async () => reply.body, headers: {get: () => ""}};
            };
            const secretResolver = createSecretResolver({env: {EXAMPLE_HOSPITAL_SECRETS: JSON.stringify({
                fhirBearerToken: "fhir-token-from-ref", hl7v2GatewayApiKey: "gw-key-from-ref"
            })}});
            server = buildApp(CUSTOMERS_LOCATION, {fetchImpl, secretResolver, audit: (e) => audits.push(e)}).listen(0, "127.0.0.1");
            await new Promise((r) => server.once("listening", r));
            client = new Client({name: "mcp-spec", version: "1.0.0"});
            await client.connect(new StreamableHTTPClientTransport(
                new URL(`http://127.0.0.1:${server.address().port}/mcp`),
                {requestInit: {headers: {Authorization: `Bearer ${KEY}`}}}
            ));
        });

        afterEach(async function () {
            delete process.env.ENABLE_OUTBOUND_DELIVERY;
            await client.close();
            await new Promise((r) => server.close(r));
        });

        const call = (name, args = {}) => client.callTool({name, arguments: args});
        const ok = (res) => {
            assert.ok(!res.isError, res.content[0].text);
            return JSON.parse(res.content[0].text);
        };

        it("sends to a customer's FHIR target with auth from its secretRef, and audits without the body", async function () {
            const bundle = {resourceType: "Bundle", type: "collection", entry: [{resource: PATIENT}]};
            ok(await call("fhir_send", {customerId: "example-hospital", resource: bundle}));
            assert.strictEqual(calls.length, 1);
            assert.ok(calls[0].url.startsWith("https://fhir.example-hospital.org/fhir/r4"), calls[0].url);
            assert.strictEqual(header(calls[0].init, "Authorization"), "Bearer fhir-token-from-ref");
            const sent = JSON.parse(calls[0].init.body); // target mode conditional_update -> Bundle becomes a transaction of conditional PUTs
            assert.strictEqual(sent.type, "transaction");
            assert.strictEqual(sent.entry[0].request.method, "PUT");
            assert.deepStrictEqual(audits, [{status: 200, template: "mcp:fhir_send@fhir.example-hospital.org", controlId: ""}]);
        });

        it("sends to a plain URL without auth", async function () {
            ok(await call("fhir_send", {baseUrl: "http://fhir.local:8080/fhir", resource: JSON.stringify(PATIENT)}));
            assert.ok(calls[0].url.startsWith("http://fhir.local:8080/fhir"), calls[0].url);
            assert.strictEqual(header(calls[0].init, "Authorization"), undefined);
            assert.strictEqual(JSON.parse(calls[0].init.body).id, "p1");
        });

        it("requires exactly one of customerId and a URL", async function () {
            const both = await call("fhir_send", {customerId: "example-hospital", baseUrl: "http://x/fhir", resource: PATIENT});
            assert.match(both.content[0].text, /either customerId or baseUrl/);
            const neither = await call("hl7v2_send", {message: ADT_OUT});
            assert.match(neither.content[0].text, /either customerId or gatewayUrl/);
            assert.strictEqual(calls.length, 0);
        });

        it("validates against a customer's FHIR server", async function () {
            reply = {status: 200, body: JSON.stringify({resourceType: "OperationOutcome", issue: [{severity: "warning", code: "x"}]})};
            const result = ok(await call("validate_fhir", {customerId: "example-hospital", resource: PATIENT}));
            assert.strictEqual(result.issues.length, 1);
            assert.ok(calls[0].url.endsWith("/$validate"), calls[0].url);
        });

        it("blocks both sends, but not validate, when ENABLE_OUTBOUND_DELIVERY=false", async function () {
            process.env.ENABLE_OUTBOUND_DELIVERY = "false";
            const fhir = await call("fhir_send", {baseUrl: "http://fhir.local/fhir", resource: PATIENT});
            const hl7 = await call("hl7v2_send", {gatewayUrl: "http://gw.local/hl7", message: ADT_OUT});
            assert.match(fhir.content[0].text, /Outbound delivery is disabled/);
            assert.match(hl7.content[0].text, /Outbound delivery is disabled/);
            assert.strictEqual(calls.length, 0);
            ok(await call("validate_fhir", {baseUrl: "http://fhir.local/fhir", resource: PATIENT}));
        });

        it("sends HL7v2 to a customer's gateway and returns the ACK, or isError with the ACK on a NACK", async function () {
            reply = {status: 200, body: JSON.stringify({ack: "MSH|^~\\&|KIS|EXHOSP|FHIR_CONVERTER|EXHOSP|20261221120001||ACK|A1|P|2.5.1\rMSA|AA|CTRL-42"})};
            const accepted = ok(await call("hl7v2_send", {customerId: "example-hospital", message: ADT_OUT}));
            assert.strictEqual(accepted.ack.ackCode, "AA");
            assert.strictEqual(calls[0].url, "https://hl7-gateway.example-hospital.org/v1/hl7v2");
            assert.strictEqual(header(calls[0].init, "X-Gateway-Key"), "gw-key-from-ref");

            reply = {status: 200, body: JSON.stringify({ack: "MSH|^~\\&|KIS|EXHOSP|FHIR_CONVERTER|EXHOSP|20261221120002||ACK|A2|P|2.5.1\rMSA|AE|CTRL-42|Unknown patient"})};
            const rejected = await call("hl7v2_send", {customerId: "example-hospital", message: ADT_OUT});
            assert.strictEqual(rejected.isError, true);
            assert.match(rejected.content[0].text, /NACK \(AE\)/);
            assert.match(rejected.content[0].text, /"ackCode": "AE"/);
            assert.deepStrictEqual(audits.map((a) => [a.status, a.template, a.controlId]), [
                [200, "mcp:hl7v2_send@hl7-gateway.example-hospital.org", "CTRL-42"],
                [422, "mcp:hl7v2_send@hl7-gateway.example-hospital.org", "CTRL-42"]
            ]);
        });
    });
});

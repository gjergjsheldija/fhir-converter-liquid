// MCP endpoint (/mcp, Streamable HTTP) over customers. See specs/mcp/.
import {hostHeaderValidation, originValidation, toNodeHandler} from "@modelcontextprotocol/node";
import {createMcpHandler, McpServer} from "@modelcontextprotocol/server";
import * as z from "zod";
import {FHIR_TO_HL7V2_LIQUID_TEMPLATE_LOCATION, HL7V2_LIQUID_TEMPLATE_LOCATION} from "../constants/constants.js";
import {appendAuditAsync} from "../conversions/convertAudit.js";
import {readProjectTemplateSource} from "../conversions/runConversion.js";
import {
    createCustomer,
    getRedactedCustomerSummary,
    listCustomers,
    listLiquidTemplates,
    loadCustomer,
    updateCustomerConfig,
    writeCustomerTemplate
} from "../customers/customerConfig.js";
import {isOutboundDeliveryDisabled, mapFhirDeliveryMode} from "../customers/customerPipeline.js";
import {addTestCase, convertForCustomer, listTestCases, runTestCases} from "../customers/customerTests.js";
import {sendResource, validateResource} from "../fhir/sendResource.js";
import {extractMshMetadata, sendHl7v2ToGateway} from "../hl7v2/sendHl7v2.js";
import {external as libraryFilters} from "../liquid-converter/liquid-helpers.js";
import {defaultSecretResolver} from "../vault/secretResolver.js";

const DEFAULT_ALLOWED_HOSTS = "localhost,127.0.0.1,[::1]";
const direction = z.enum(["inbound", "outbound"]).describe("inbound = HL7v2 -> FHIR, outbound = FHIR -> HL7v2");
const customerId = z.string().describe("Customer folder name under CUSTOMERS_ROOT");
const READ_ONLY = {readOnlyHint: true, openWorldHint: false};
const OVERWRITES = {readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false};

function isMcpEnabled() {
    return process.env.MCP_ENABLED === "true" && Boolean(process.env.CONVERT_API_KEY);
}

function allowedHosts() {
    return (process.env.MCP_ALLOWED_HOSTS || DEFAULT_ALLOWED_HOSTS).split(",").map((h) => h.trim()).filter(Boolean);
}

function json(value) {
    return {content: [{type: "text", text: JSON.stringify(value, null, 2)}]};
}

function toolError(err) {
    const message = err && err.message ? err.message : String(err);
    const detail = err && err.detail !== undefined ? "\n" + JSON.stringify(err.detail, null, 2) : "";
    return {isError: true, content: [{type: "text", text: message + detail}]};
}

function httpError(status, message) {
    return Object.assign(new Error(message), {status});
}

// Either a customer's configured target (auth from its secretRefs) or a plain URL with no auth.
async function resolveTarget(args, kind, urlKey, customersRoot) {
    if (Boolean(args.customerId) === Boolean(args[urlKey])) {
        throw httpError(400, `Pass either customerId or ${urlKey}, not both.`);
    }
    if (args[urlKey]) {
        return {url: args[urlKey], auth: undefined, target: {}};
    }
    const customer = await loadCustomer(args.customerId, customersRoot);
    const target = customer.targets && customer.targets[kind];
    if (!target || typeof target.baseUrl !== "string" || !target.baseUrl.trim()) {
        throw httpError(400, `Customer '${customer.customerId}' has no targets.${kind}.baseUrl configured.`);
    }
    return {url: target.baseUrl, auth: target.auth, target, customerId: customer.customerId};
}

function hostOf(url) {
    try {
        return new URL(url).host;
    } catch (err) {
        return "";
    }
}

function parseResource(value) {
    if (typeof value !== "string") {
        return value;
    }
    try {
        return JSON.parse(value);
    } catch (err) {
        throw httpError(400, "resource must be a FHIR JSON object or a JSON string.");
    }
}

function assertDeliveryEnabled() {
    if (isOutboundDeliveryDisabled()) {
        throw httpError(403, "Outbound delivery is disabled (ENABLE_OUTBOUND_DELIVERY=false).");
    }
}

// Wraps a handler so a throw becomes an isError tool result instead of a protocol error.
function safe(handler) {
    return async (args) => {
        try {
            return await handler(args);
        } catch (err) {
            return toolError(err);
        }
    };
}

function builtinDir(dir) {
    return dir === "inbound" ? HL7V2_LIQUID_TEMPLATE_LOCATION : FHIR_TO_HL7V2_LIQUID_TEMPLATE_LOCATION;
}

export function createServer({workerPool, recorder, customersRoot, secretResolver = defaultSecretResolver, fetchImpl, audit}) {
    const writeAudit = audit || ((entry) => appendAuditAsync(entry).catch(() => {}));
    // One audit line per send: status, tool@host, MSH-10. Never the body.
    const audited = async (tool, url, controlId, send) => {
        const template = `mcp:${tool}@${hostOf(url)}`;
        try {
            const result = await send();
            writeAudit({status: result.status || 200, template, controlId});
            return result;
        } catch (err) {
            writeAudit({status: Number.isInteger(err.status) ? err.status : 500, template, controlId});
            throw err;
        }
    };
    const server = new McpServer({name: "fhir-converter-liquid", version: "0.2.0"});

    server.registerTool("list_customers", {
        description: "List customers (secrets redacted), with their inbound and outbound template overrides.",
        inputSchema: z.object({}),
        annotations: READ_ONLY
    }, safe(async () => json(await listCustomers(customersRoot))));

    server.registerTool("get_customer", {
        description: "Get one customer's configuration (secrets redacted).",
        inputSchema: z.object({customerId}),
        annotations: READ_ONLY
    }, safe(async (args) => json(getRedactedCustomerSummary(await loadCustomer(args.customerId, customersRoot)))));

    server.registerTool("list_templates", {
        description: "List a customer's own entry templates and the built-in ones for a direction.",
        inputSchema: z.object({customerId, direction}),
        annotations: READ_ONLY
    }, safe(async (args) => {
        const customer = await loadCustomer(args.customerId, customersRoot);
        return json({
            customer: args.direction === "inbound" ? customer.templates.input : customer.templates.output,
            builtin: await listLiquidTemplates(builtinDir(args.direction))
        });
    }));

    server.registerTool("read_template", {
        description: "Read a template the customer would use: its own override first, then the built-in fallback.",
        inputSchema: z.object({customerId, direction, name: z.string().describe("Template name, e.g. ADT_A01")}),
        annotations: READ_ONLY
    }, safe(async (args) => {
        const customer = await loadCustomer(args.customerId, customersRoot);
        const ownDir = args.direction === "inbound" ? customer.inputDir : customer.outputDir;
        const own = await readProjectTemplateSource({templateDirectory: ownDir}, args.name);
        if (own !== null) {
            return json({source: "customer", content: own});
        }
        const fallback = !(customer.defaults && customer.defaults.fallbackToBuiltin === false);
        const builtin = fallback ? await readProjectTemplateSource({templateDirectory: builtinDir(args.direction)}, args.name) : null;
        if (builtin === null) {
            return toolError(`Template '${args.name}' not found for customer '${customer.customerId}'.`);
        }
        return json({source: "builtin", content: builtin});
    }));

    server.registerTool("list_filters", {
        description: "List the Liquid filters available to templates.",
        inputSchema: z.object({}),
        annotations: READ_ONLY
    }, safe(async () => json(libraryFilters.map((f) => ({name: f.name, description: f.description || ""})))));

    server.registerTool("convert", {
        description: "Convert one message with a customer's templates. inbound: data is HL7v2 text, returns FHIR. " +
            "outbound: data is a FHIR JSON string, returns HL7v2. Never delivers anywhere.",
        inputSchema: z.object({
            customerId,
            direction,
            template: z.string().describe("Template name, e.g. ADT_A01 or MDM_T02"),
            data: z.string().describe("HL7v2 message (inbound) or FHIR resource JSON (outbound)"),
            timezone: z.string().optional()
        }),
        annotations: READ_ONLY
    }, safe(async (args) => json(await convertForCustomer({...args, customersRoot, workerPool, recorder}))));

    server.registerTool("create_customer", {
        description: "Create a customer folder with config.yaml and input/ and/or output/. " +
            "startingPoint 'empty': only the customer's own templates render. " +
            "'baseline': the built-in v7.0 templates apply until overridden with write_template.",
        inputSchema: z.object({
            customerId,
            name: z.string().min(1).max(120),
            description: z.string().optional(),
            directions: z.array(direction).min(1).default(["inbound", "outbound"]),
            startingPoint: z.enum(["empty", "baseline"])
        }),
        annotations: {readOnlyHint: false, destructiveHint: false, openWorldHint: false}
    }, safe(async (args) => json(getRedactedCustomerSummary(await createCustomer(customersRoot, args)))));

    server.registerTool("update_customer_config", {
        description: "Deep-merge a patch into a customer's config.yaml (lists replace). Allowed keys: name, description, " +
            "directions, identifiers, hl7v2, targets, defaults. Credentials only as secretRef URIs " +
            "(env://, aws-sm://, vault://, infisical://, file://), never plaintext.",
        inputSchema: z.object({customerId, patch: z.record(z.string(), z.unknown())}),
        annotations: OVERWRITES
    }, safe(async (args) => json(getRedactedCustomerSummary(await updateCustomerConfig(customersRoot, args.customerId, args.patch)))));

    server.registerTool("write_template", {
        description: "Create or replace a customer template: inbound -> input/<name>.liquid, outbound -> output/<name>.liquid. " +
            "Partials go in subfolders with a leading underscore, e.g. R2/_Patient.",
        inputSchema: z.object({
            customerId,
            direction,
            name: z.string().describe("Template path without .liquid, e.g. ADT_A01 or R2/_Patient"),
            content: z.string()
        }),
        annotations: OVERWRITES
    }, safe(async (args) => json(await writeCustomerTemplate(customersRoot, args.customerId, args.direction, args.name, args.content))));

    const caseName = z.string().describe("Case folder name: lowercase letters, digits, '.', '_', '-'");

    server.registerTool("add_test_case", {
        description: "Convert a message with a customer's templates and store the output as the expected result in " +
            "customers/<id>/tests/<direction>/<case>/. Review the returned output: it becomes the golden.",
        inputSchema: z.object({
            customerId,
            direction,
            case: caseName,
            template: z.string(),
            data: z.string().describe("HL7v2 message (inbound) or FHIR resource JSON (outbound)"),
            timezone: z.string().optional(),
            description: z.string().optional(),
            overwrite: z.boolean().default(false)
        }),
        annotations: {readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false}
    }, safe(async (args) => json(await addTestCase({...args, caseName: args.case, customersRoot, workerPool, recorder}))));

    server.registerTool("list_test_cases", {
        description: "List a customer's stored test cases.",
        inputSchema: z.object({customerId, direction: direction.optional()}),
        annotations: READ_ONLY
    }, safe(async (args) => json(await listTestCases({...args, customersRoot}))));

    server.registerTool("run_tests", {
        description: "Re-run a customer's test cases and diff against the stored expected output. inbound: Bundle resource " +
            "diff (Provenance generation time ignored). outbound: segment diff (MSH-7 and MSH-10 ignored).",
        inputSchema: z.object({customerId, direction: direction.optional(), case: caseName.optional()}),
        annotations: READ_ONLY
    }, safe(async (args) => json(await runTestCases({...args, caseName: args.case, customersRoot, workerPool, recorder}))));

    const resource = z.union([z.record(z.string(), z.unknown()), z.string()]).describe("FHIR resource or Bundle (object or JSON string)");
    const fhirTargetArgs = {
        customerId: customerId.optional().describe("Use this customer's targets.fhirServer (auth from its secretRefs)"),
        baseUrl: z.string().optional().describe("Or any FHIR base URL (no auth)")
    };

    server.registerTool("validate_fhir", {
        description: "Validate a FHIR resource against {base}/$validate of a customer's FHIR server or any URL. Returns OperationOutcome issues.",
        inputSchema: z.object({...fhirTargetArgs, resource, profile: z.string().optional()}),
        annotations: {readOnlyHint: true, openWorldHint: true}
    }, safe(async (args) => {
        const t = await resolveTarget(args, "fhirServer", "baseUrl", customersRoot);
        return json(await validateResource(t.url, parseResource(args.resource), t.auth, {
            profile: args.profile, timeoutMs: t.target.timeoutMs, secretResolver, fetchImpl
        }));
    }));

    server.registerTool("fhir_send", {
        description: "POST a FHIR resource or Bundle to a customer's FHIR server or any URL. mode: standard, conditional_create " +
            "(If-None-Exist transaction), or conditional_update (PUT by identifier); default is the customer's target mode.",
        inputSchema: z.object({
            ...fhirTargetArgs,
            resource,
            mode: z.enum(["standard", "conditional_create", "conditional_update"]).optional()
        }),
        annotations: {readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true}
    }, safe(async (args) => {
        assertDeliveryEnabled();
        const t = await resolveTarget(args, "fhirServer", "baseUrl", customersRoot);
        const body = parseResource(args.resource);
        const mode = args.mode || t.target.mode || "standard";
        return json(await audited("fhir_send", t.url, "", () => sendResource(t.url, body, t.auth, {
            ...mapFhirDeliveryMode(mode), timeoutMs: t.target.timeoutMs, secretResolver, fetchImpl
        })));
    }));

    server.registerTool("hl7v2_send", {
        description: "Send an HL7v2 message to a customer's HL7v2 gateway or any gateway URL and check the MSA application ACK.",
        inputSchema: z.object({
            customerId: customerId.optional().describe("Use this customer's targets.hl7v2Gateway (auth from its secretRefs)"),
            gatewayUrl: z.string().optional().describe("Or any gateway URL (no auth)"),
            message: z.string().describe("HL7v2 message starting with MSH"),
            requireApplicationAck: z.boolean().optional()
        }),
        annotations: {readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true}
    }, safe(async (args) => {
        assertDeliveryEnabled();
        const t = await resolveTarget(args, "hl7v2Gateway", "gatewayUrl", customersRoot);
        const requireAck = args.requireApplicationAck !== undefined
            ? args.requireApplicationAck
            : t.target.requireApplicationAck !== false;
        const controlId = extractMshMetadata(args.message).messageControlId || "";
        return json(await audited("hl7v2_send", t.url, controlId, () => sendHl7v2ToGateway(t.url, args.message, t.auth, {
            format: t.target.format || "json_envelope",
            requireApplicationAck: requireAck,
            encoding: t.target.encoding,
            customerId: t.customerId,
            timeoutMs: t.target.timeoutMs,
            secretResolver,
            fetchImpl
        })));
    }));

    return server;
}

export default function registerMcpRoute(app, {requireApiKey, ...deps}) {
    const handle = toNodeHandler(createMcpHandler(() => createServer(deps)));

    app.all("/mcp", function (req, res, next) {
        if (!isMcpEnabled()) {
            res.status(404).end();
            return;
        }
        next();
    }, requireApiKey, function (req, res) {
        const hosts = allowedHosts();
        if (!hostHeaderValidation(hosts)(req, res) || !originValidation(hosts)(req, res)) {
            return;
        }
        // The morgan logger (lib/logging/custom.js) prints req.body when the response ends;
        // hand the body to MCP and clear it so tool arguments (HL7/FHIR, PHI) never reach the log.
        const body = req.body;
        req.body = undefined;
        handle(req, res, body);
    });
}

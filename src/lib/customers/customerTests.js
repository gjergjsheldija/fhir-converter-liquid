// Per-customer test cases: customers/<id>/tests/<direction>/<case>/. See specs/mcp/03.
import {mkdir, readFile, readdir, stat, writeFile} from "fs/promises";
import {join} from "path";
import yaml from "js-yaml";
import {bundleResourceDiff} from "../projects/bundleResourceDiff.js";
import {CUSTOMER_ID_REGEX, DIRECTIONS, loadCustomer} from "./customerConfig.js";
import {runCustomerInbound, runCustomerOutbound} from "./customerPipeline.js";

const FILES = {
    inbound: {input: "input.hl7", expected: "expected.json"},
    outbound: {input: "input.json", expected: "expected.hl7"}
};

function httpError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
}

// Runs one conversion for a customer without delivering. Returns the FHIR resource (inbound) or HL7v2 text (outbound).
export async function convertForCustomer({customerId, customersRoot, direction, template, data, timezone, workerPool, recorder}) {
    const customer = await loadCustomer(customerId, customersRoot);
    if (!customer.directions.includes(direction)) {
        throw httpError(400, `Customer '${customer.customerId}' does not declare the ${direction} direction.`);
    }
    const run = direction === "inbound" ? runCustomerInbound : runCustomerOutbound;
    const {status, resultMessage} = await run({
        customer,
        customersRoot,
        templateName: template,
        srcData: data,
        timezone,
        deliver: false,
        workerPool,
        recorder
    });
    if (status >= 400) {
        throw httpError(status, (resultMessage && resultMessage.error && resultMessage.error.message) || "Conversion failed.");
    }
    return direction === "inbound" ? resultMessage.fhirResource : resultMessage.hl7v2Message;
}

function canonical(value) {
    if (Array.isArray(value)) {
        return "[" + value.map(canonical).join(",") + "]";
    }
    if (value && typeof value === "object") {
        return "{" + Object.keys(value).sort().map((k) => JSON.stringify(k) + ":" + canonical(value[k])).join(",") + "}";
    }
    return JSON.stringify(value === undefined ? null : value);
}

// The built-in templates stamp the current time into Provenance.text.div ("generated on <ISO time>").
function withoutGenerationTime(resource) {
    const copy = JSON.parse(JSON.stringify(resource));
    for (const entry of (copy && Array.isArray(copy.entry) ? copy.entry : [])) {
        const res = entry && entry.resource;
        if (res && res.resourceType === "Provenance" && res.text && typeof res.text.div === "string") {
            res.text.div = res.text.div.replace(/generated on \S+/g, "generated on <time>");
        }
    }
    return copy;
}

export function compareFhir(actual, expected) {
    const a = withoutGenerationTime(actual);
    const e = withoutGenerationTime(expected);
    if (canonical(a) === canonical(e)) {
        return {ok: true, diff: null};
    }
    const isBundle = (v) => v && v.resourceType === "Bundle";
    return {ok: false, diff: isBundle(a) && isBundle(e) ? bundleResourceDiff(a, e) : "Output differs (not a Bundle)."};
}

function segmentsWithoutVolatileMsh(text) {
    return String(text).split(/\r\n|\r|\n/).filter((s) => s.length > 0).map((segment) => {
        if (!segment.startsWith("MSH")) {
            return segment;
        }
        const fields = segment.split("|");
        // fields[n - 1] is MSH-n (MSH-1 is the field separator itself): blank MSH-7 time and MSH-10 control id.
        for (const index of [6, 9]) {
            if (fields.length > index) {
                fields[index] = "";
            }
        }
        return fields.join("|");
    });
}

export function compareHl7v2(actual, expected) {
    const a = segmentsWithoutVolatileMsh(actual);
    const e = segmentsWithoutVolatileMsh(expected);
    const diff = [];
    for (let i = 0; i < Math.max(a.length, e.length); i++) {
        if (a[i] !== e[i]) {
            diff.push({segment: i, expected: e[i] === undefined ? null : e[i], actual: a[i] === undefined ? null : a[i]});
        }
    }
    return {ok: diff.length === 0, diff: diff.length ? diff : null};
}

function caseDir(customer, direction, caseName) {
    if (!DIRECTIONS.includes(direction)) {
        throw httpError(400, "direction must be inbound or outbound.");
    }
    if (typeof caseName !== "string" || !CUSTOMER_ID_REGEX.test(caseName)) {
        throw httpError(400, "Invalid case name (lowercase letters, digits, '.', '_', '-').");
    }
    return join(customer.customerDir, "tests", direction, caseName);
}

async function exists(p) {
    return stat(p).then(() => true, () => false);
}

export async function addTestCase(options) {
    const {customerId, customersRoot, direction, caseName, template, data, timezone, description, overwrite} = options;
    const customer = await loadCustomer(customerId, customersRoot);
    const dir = caseDir(customer, direction, caseName);
    if (!overwrite && await exists(dir)) {
        throw httpError(409, `Test case '${direction}/${caseName}' already exists; pass overwrite to replace it.`);
    }
    const output = await convertForCustomer(options);

    await mkdir(dir, {recursive: true});
    const meta = {template, ...(timezone ? {timezone} : {}), ...(description ? {description} : {})};
    await writeFile(join(dir, "case.yaml"), yaml.dump(meta), "utf8");
    await writeFile(join(dir, FILES[direction].input), data, "utf8");
    const expected = direction === "inbound" ? JSON.stringify(output, null, 2) + "\n" : output;
    await writeFile(join(dir, FILES[direction].expected), expected, "utf8");
    return {direction, case: caseName, template, expected: output};
}

async function readCase(dir) {
    return yaml.load(await readFile(join(dir, "case.yaml"), "utf8"), {schema: yaml.JSON_SCHEMA}) || {};
}

export async function listTestCases({customerId, customersRoot, direction}) {
    const customer = await loadCustomer(customerId, customersRoot);
    const cases = [];
    for (const dirName of direction ? [direction] : DIRECTIONS) {
        const base = join(customer.customerDir, "tests", dirName);
        const entries = await readdir(base, {withFileTypes: true}).catch(() => []);
        for (const entry of entries.filter((e) => e.isDirectory() && CUSTOMER_ID_REGEX.test(e.name)).sort((x, y) => x.name.localeCompare(y.name))) {
            const meta = await readCase(join(base, entry.name)).catch(() => ({}));
            cases.push({direction: dirName, case: entry.name, template: meta.template || "", description: meta.description || ""});
        }
    }
    return cases;
}

export async function runTestCases(options) {
    const {customerId, customersRoot, direction, caseName} = options;
    const customer = await loadCustomer(customerId, customersRoot);
    const cases = (await listTestCases({customerId, customersRoot, direction}))
        .filter((c) => !caseName || c.case === caseName);
    const results = [];
    for (const c of cases) {
        const dir = caseDir(customer, c.direction, c.case);
        try {
            const meta = await readCase(dir);
            const data = await readFile(join(dir, FILES[c.direction].input), "utf8");
            const expectedText = await readFile(join(dir, FILES[c.direction].expected), "utf8");
            const actual = await convertForCustomer({...options, direction: c.direction, template: meta.template, data, timezone: meta.timezone});
            const outcome = c.direction === "inbound"
                ? compareFhir(actual, JSON.parse(expectedText))
                : compareHl7v2(actual, expectedText);
            results.push({direction: c.direction, case: c.case, ...outcome});
        } catch (err) {
            results.push({direction: c.direction, case: c.case, ok: false, diff: null, error: err.message});
        }
    }
    const passed = results.filter((r) => r.ok).length;
    return {passed, failed: results.length - passed, results};
}

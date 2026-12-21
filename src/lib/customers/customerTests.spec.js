import assert from "assert";
import {compareFhir, compareHl7v2} from "./customerTests.js";

describe("customer test comparison (specs/mcp/03)", function () {
    const msh = (time, control) => `MSH|^~\\&|APP|FAC|RCV|RFAC|${time}||MDM^T02|${control}|P|2.5.1`;

    it("ignores MSH-7 and MSH-10 but reports other segment changes", function () {
        const expected = [msh("20260101000000", "A1"), "PID|1||MRN-1"].join("\r");
        assert.strictEqual(compareHl7v2([msh("20261221120000", "B2"), "PID|1||MRN-1"].join("\n"), expected).ok, true);
        const changed = compareHl7v2([msh("20261221120000", "B2"), "PID|1||MRN-2"].join("\r"), expected);
        assert.strictEqual(changed.ok, false);
        assert.deepStrictEqual(changed.diff, [{segment: 1, expected: "PID|1||MRN-1", actual: "PID|1||MRN-2"}]);
        assert.strictEqual(compareHl7v2(expected + "\rOBX|1", expected).diff[0].expected, null);
    });

    it("ignores the Provenance generation time but reports resource changes", function () {
        const bundle = (time, family) => ({
            resourceType: "Bundle",
            entry: [
                {resource: {resourceType: "Provenance", id: "p", text: {div: `<div>Resource bundle generated on ${time} using X.</div>`}}},
                {resource: {resourceType: "Patient", id: "pat", name: [{family}]}}
            ]
        });
        assert.strictEqual(compareFhir(bundle("2026-12-21T08:54:19.086Z", "A"), bundle("2026-01-01T00:00:00.000Z", "A")).ok, true);
        const changed = compareFhir(bundle("2026-12-21T08:54:19.086Z", "B"), bundle("2026-01-01T00:00:00.000Z", "A"));
        assert.strictEqual(changed.ok, false);
        assert.deepStrictEqual(changed.diff.changed.map((c) => c.key), ["Patient/pat"]);
    });

    it("compares non-Bundle output in full", function () {
        assert.strictEqual(compareFhir({resourceType: "Patient", id: "a"}, {resourceType: "Patient", id: "a"}).ok, true);
        const diff = compareFhir({resourceType: "Patient", id: "a"}, {resourceType: "Patient", id: "b"});
        assert.strictEqual(diff.ok, false);
        assert.match(diff.diff, /not a Bundle/);
    });
});

// A tenant of the mock server per test: its key, and how it gets into a site's URL.
import { expect, test } from "@playwright/test";
import { mockTenant } from "../../src/fixtures.js";
import { Sites } from "../../src/page/Sites.js";

test("sites: more URL parameters (a mock tenant) before the #hash", () => {
	const sites = new Sites({ App: "test/flp.html#app-preview" }, "EN", "none", { "sap-client": "t1" });
	expect(sites.url("App")).toBe("test/flp.html?sap-language=EN&sap-ui-animation-mode=none&sap-client=t1#app-preview");
});

test("mock tenants: one per test, one per journey, a new one on a retry", () => {
	const info = (testId, file, tags = [], retry = 0) => ({ testId, file, tags, retry });
	expect(mockTenant(info("a", "f.feature"))).not.toBe(mockTenant(info("b", "f.feature")));
	expect(mockTenant(info("a", "j.feature", ["@journey"]))).toBe(mockTenant(info("b", "j.feature", ["@journey"])));
	expect(mockTenant(info("a", "f.feature", [], 1))).not.toBe(mockTenant(info("a", "f.feature")));
	expect(mockTenant(info("a", "f.feature"))).toMatch(/^t[0-9a-z]+$/);
});

// Tests of what Gherkin cannot express: failures and their messages, and counts of tables
// that render only part of their rows.
import { expect, test } from "@playwright/test";
import { ControlKind } from "../../src/find/ControlKind.js";
import { Finder } from "../../src/find/Finder.js";
import { TextTarget } from "../../src/grammar/Target.js";
import { Waiting } from "../../src/page/Waiting.js";
import { Table } from "../../src/table/Table.js";

async function open(page, id) {
	await page.goto(`sample.html?id=${encodeURIComponent(id)}`);
	await new Waiting(page).untilReady();
}

test("an ambiguous target fails and says how to pick one", async ({ page }) => {
	await open(page, "Button");
	const error = await new TextTarget("Reject").resolve(page.locator("body"), { strict: true }).catch((e) => e);
	expect(error.message).toContain("ambiguous: 2 visible elements match");
	expect(error.message).toContain("at the \"<area>\"");
});

test("a missing target lists what is visible, closest first", async ({ page }) => {
	await open(page, "Button");
	const error = await ControlKind.of("button").find(page.locator("body"), "Acept", { timeout: 500 }).catch((e) => e);
	expect(error.message).toMatch(/button "Acept" not found .*Visible button\/menuitems: "Accept"/);
});

test("aria-hidden helpers of a control do not make it ambiguous", async ({ page }) => {
	await open(page, "ListItemTypes");
	const box = await Finder.first([page.getByLabel("List Item type:", { exact: true })], { strict: true });
	await expect(box).toHaveAttribute("role", "combobox");
});

for (const [id, rows] of [
	["sap.ui.table/Basic", 123], // renders ~20 rows, aria-rowcount says 124 incl. header
	["ListGrowing", 123], // "More [ 4 / 123 ]"
	["TableMultiSelectMode", 123], // title counter "Products (123)", 100 rendered
	["ListItemTypes", 100] // all rendered, no counter
]) {
	test(`${id} reports ${rows} rows`, async ({ page }) => {
		await open(page, id);
		await expect.poll(() => Table.count(page.locator("body"))).toBe(rows);
	});
}

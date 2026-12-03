// Tests of what Gherkin cannot express: failures and their messages, and counts of tables
// that render only part of their rows.
import { expect, test } from "@playwright/test";
import { Kind } from "../../src/find/Kind.js";
import { Finder } from "../../src/find/Finder.js";
import { KIND_ROLES, TEXT_KINDS } from "../../src/vocabulary/kind.js";
import { AnyWithText, KindWithText } from "../../src/vocabulary/target.js";
import { Waiting } from "../../src/page/Waiting.js";
import { Table } from "../../src/table/Table.js";

async function open(page, id) {
	await page.goto(`sample.html?id=${encodeURIComponent(id)}`);
	await new Waiting(page).untilReady();
}

test("an ambiguous target fails and says how to pick one", async ({ page }) => {
	await open(page, "Button");
	const error = await new AnyWithText("Reject").find(page.locator("body"), { strict: true }).catch((e) => e);
	expect(error.message).toContain("ambiguous: 2 visible elements match");
	expect(error.message).toContain("at the \"<area>\"");
});

test("a missing target lists what is visible, closest first", async ({ page }) => {
	await open(page, "Button");
	const error = await Kind.of("button").find(page.locator("body"), "Acept", { timeout: 500 }).catch((e) => e);
	expect(error.message).toMatch(/button "Acept" not found .*Visible button\/menuitems: "Accept"/);
});

test("typed targets do not match text outside their kind", async ({ page }) => {
	await page.setContent('<span>Target text</span><div role="alert">Target text</div>');
	const root = page.locator("body");

	for (const kind of Object.keys(KIND_ROLES).filter((name) => !TEXT_KINDS.includes(name))) {
		const target = new KindWithText(Kind.of(kind), "Target text");
		expect(await target.isVisibleIn(root), `the ${kind} target`).toBe(false);
	}
});

test("a row target ignores a toast but finds a row without an exposed row role", async ({ page }) => {
	await page.setContent('<table><tbody><tr role="presentation"><td>Keyboard</td></tr></tbody></table>' +
		'<div role="alert">Product "Monitor" deleted</div>');
	const root = page.locator("body");
	const missing = new KindWithText(Kind.of("row"), "Monitor");
	expect(await missing.isVisibleIn(root)).toBe(false);
	await expect(missing.find(root, { timeout: 100 })).rejects.toThrow(/row "Monitor" not found/);

	const present = new KindWithText(Kind.of("row"), "Keyboard");
	expect(await present.isVisibleIn(root)).toBe(true);
	await expect(await present.find(root, { timeout: 100 })).toHaveAttribute("role", "presentation");
});

test("kind targets still find visible text inside their role", async ({ page }) => {
	await page.setContent('<span>Open details</span><a href="/details" aria-label="Different name">Open details</a>');
	const root = page.locator("body");
	const link = new KindWithText(Kind.of("link"), "Open details");

	expect(await link.isVisibleIn(root)).toBe(true);
	await expect(await link.find(root)).toHaveAttribute("aria-label", "Different name");
	await page.locator("a").evaluate((element) => element.remove());
	expect(await link.isVisibleIn(root)).toBe(false);
});

test("text targets still match text outside controls", async ({ page }) => {
	await page.setContent("<span>Saved</span>");
	expect(await new KindWithText(Kind.of("text"), "Saved").isVisibleIn(page.locator("body"))).toBe(true);
});

test("aria-hidden helpers of a control do not make it ambiguous", async ({ page }) => {
	await open(page, "ListItemTypes");
	const box = await Finder.findOne([page.getByLabel("List Item type:", { exact: true })], { strict: true });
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

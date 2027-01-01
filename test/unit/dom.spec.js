// Tests of what Gherkin cannot express: failures and their messages, and counts of tables
// that render only part of their rows.
/* global document, Element */
import { expect, test } from "./test.js";
import { Kind } from "../../src/find/Kind.js";
import { Areas } from "../../src/find/Areas.js";
import { userClick } from "../../src/find/click.js";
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

const PRODUCTS = `<table><thead><tr><th>Name</th><th>Status</th></tr></thead><tbody>
	<tr><td class="sapMListTblHighlightCell"><div class="sapMLIBHighlightError"></div></td><td>Monitor</td><td>Sold out</td></tr>
	</tbody></table>`;

test("an unknown column: says which there are", async ({ page }) => {
	await page.setContent(PRODUCTS);
	await expect(new Table(page.locator("table")).columnIndex("Price", { timeout: 100 }))
		.rejects.toThrow('column "Price" not found, columns are: Name | Status');
});

test("a row is checked by its cells and its highlight", async ({ page }) => {
	await page.setContent(PRODUCTS);
	const table = new Table(page.locator("table"));
	await table.expectRow(1, { $row: "1", $highlight: "Error", Name: "Monitor", Status: "" });
	const error = await table.expectRow(1, { Name: "Notebook" }).catch((e) => e).then((e) => e.message);
	expect(error).toContain('row 1, column "Name"');
});

test.describe("the number in a table's title and its line items", () => {
	const TWO_ROWS = PRODUCTS.replace("</tbody>", "<tr><td>Notebook</td><td>Available</td></tr></tbody>");
	const list = (toolbar, table = TWO_ROWS) => `<div class="sapMList"><div role="toolbar">${toolbar}</div>${table}</div>`;
	const count = (page) => Table.count(page.locator("body"));

	const MORE = (loaded, all) => `<div class="sapMGrowingList"><div class="sapMGrowingListTrigger">More [ ${loaded} / ${all} ]</div></div>`;

	test("the same", async ({ page }) => {
		await page.setContent(list("<h2>Products (2)</h2>"));
		expect(await count(page)).toBe(2);
		await page.setContent(list("<h2>Products (1/2)</h2>"));
		expect(await count(page)).toBe(2);
	});

	test("greater with paging: the total", async ({ page }) => {
		await page.setContent(list("<h2>Products (1,230)</h2>", TWO_ROWS + MORE(2, "1,230")));
		expect(await count(page)).toBe(1230);
		await page.setContent(list("<h2>Products</h2>", TWO_ROWS + MORE(2, 123)));
		expect(await count(page)).toBe(123);
		await page.setContent(list("<h2>Products (123)</h2>", `${TWO_ROWS}<div class="sapMGrowingList" style="display: none"></div>`));
		expect(await count(page)).toBe(123);
	});

	test("they contradict each other: an error", async ({ page }) => {
		await page.setContent(list("<h2>Products (1)</h2>"));
		await expect(count(page)).rejects.toThrow('the title "Products (1)" says 1, but there are 2 rows');
		await page.setContent(list("<h2>Products (5)</h2>"));
		await expect(count(page)).rejects.toThrow('the title "Products (5)" says 5, but there are 2 rows');
	});

	test("no number in the title, or one beside it: the line items", async ({ page }) => {
		await page.setContent(list("<h2>Products</h2><button>Cart (0)</button>"));
		expect(await count(page)).toBe(2);
		await page.setContent(list("<button>Cart (7)</button>"));
		expect(await count(page)).toBe(2);
	});

	test("two tables, each with its own title", async ({ page }) => {
		await page.setContent(list("<h2>Products (2)</h2>") + list("<h2>Suppliers (1)</h2>", PRODUCTS));
		expect(await count(page)).toBe(3);
	});

	test("group headers are not line items", async ({ page }) => {
		const grouped = TWO_ROWS.replace("<tbody>", '<tbody><tr class="sapMGHLI"><td>Meat</td></tr>');
		await page.setContent(list("<h2>Products (2)</h2>", grouped));
		expect(await count(page)).toBe(2);
	});
});

test("no table, no rows", async ({ page }) => {
	await page.setContent("<p>Nothing here</p>");
	expect(await Table.count(page.locator("body"))).toBe(0);
});

test("the areas \"page\" and \"view\"; one that is not there", async ({ page }) => {
	await page.setContent('<main><div class="sapUiView">Orders</div></main>');
	const main = page.locator("main");
	expect(await (await Areas.find(page, main, "page")).evaluate((el) => el.tagName)).toBe("MAIN");
	await expect(await Areas.find(page, main, "view")).toHaveText("Orders");
	await expect(Areas.find(page, main, "dialog", { timeout: 100 })).rejects.toThrow('area "dialog" not found (waited 100 ms)');
});

test("all rows and all texts of a page", async ({ page }) => {
	await page.setContent(PRODUCTS);
	await expect(Kind.of("row").findAll(page.locator("body"))).toHaveCount(1);
	expect(await Kind.of("text").findAll(page.locator("body")).allInnerTexts()).toContain("Monitor");
});

test("a missing target names first what contains the text", async ({ page }) => {
	await page.setContent("<button>Send</button><button>Save</button><button>Saved searches of all users</button>");
	const names = await Finder.visibleNames(page.locator("body"), ["button"], "searches");
	expect(names).toMatch(/^Visible buttons: "Saved searches of all users"/);
});

// a UI5 control whose text lies over the part a step finds: a user's click there reaches the control
test("a click on a part covered by another part of its control goes to the control", async ({ page }) => {
	await page.setContent(`<div data-sap-ui="select" id="select" style="position:relative;width:200px;height:40px">
		<input style="position:absolute;inset:0"><span style="position:absolute;inset:0">Laptops</span></div>`);
	await page.locator("#select").evaluate((el) => el.addEventListener("click", () => { document.title = "clicked"; }));
	await userClick(page.locator("input"));
	await expect(page).toHaveTitle("clicked");
});

test("covered only when it is clicked: the click goes to the control as well", async ({ page }) => {
	await page.setContent(`<div data-sap-ui="select" id="select" style="position:relative;width:200px;height:40px">
		<input style="position:absolute;inset:0"></div>`);
	await page.locator("#select").evaluate((el) => {
		el.addEventListener("click", () => { document.title = "clicked"; });
		// drawn after the look at the page, before the click
		const cover = document.createElement("span");
		cover.style.cssText = "position:absolute;inset:0";
		const input = el.querySelector("input");
		input.getBoundingClientRect = function () {
			setTimeout(() => el.append(cover));
			return Element.prototype.getBoundingClientRect.call(this);
		};
	});
	await userClick(page.locator("input"));
	await expect(page).toHaveTitle("clicked");
});

test("a click on something that is gone fails with Playwright's own error", async ({ page }) => {
	test.setTimeout(20_000);
	await page.setContent("<p>Empty</p>");
	await expect(userClick(page.locator("button"))).rejects.toThrow(/Timeout 5000ms exceeded/);
});

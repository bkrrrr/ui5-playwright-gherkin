import { expect } from "@playwright/test";
import { Then } from "../fixtures.js";
import { cells, columnIndex, nthControl, ofKind, rowCount, rows, waitForSettled } from "../dom.js";
import { ANY, LOCATIONS, TARGETS, candidates, define, locate, resolve, rootOf } from "./grammar.js";
import { stateOf, valueOf } from "../states.js";
export { STATES } from "../states.js";

// Steps that check. They wait (up to the expect timeout) for what they expect.
// See grammar.js for targets and locations.

/**
 * @example Then I should see the button "Save" at the "page footer"
 * @example Then I should see the text "Saved" at the "message toast"
 * @example Then I should see a dialog
 */
define(Then, { before: "I should see ", targets: [...TARGETS, ANY] }, async ({ ui5 }, ref) => {
	await resolve(ui5, ref);
});

/** @example Then I should not see the button "Save" @example Then I should not see a dialog */
define(Then, { before: "I should not see ", targets: [...TARGETS, ANY] }, async ({ ui5 }, ref) => {
	await expect.poll(async () => {
		let root;
		try {
			root = await rootOf(ui5, ref);
		} catch {
			return 0; // the location itself is gone
		}
		if (ref.target.kind === "nth") {
			const n = await nthControl(root, ref.target.word, ref.target.n, { timeout: 1 }).then(() => 1, () => 0);
			return n;
		}
		for (const candidate of candidates(root, ref.target)) {
			if (await candidate.locator("visible=true").count()) {
				return 1;
			}
		}
		return 0;
	}, { message: `${ref.describe} is not visible` }).toBe(0);
});

/**
 * States: enabled, disabled, visible, hidden, checked, unchecked, on, off, selected,
 * not selected, pressed, expanded, collapsed, focused, editable, read only; value states
 * Error, Warning, Success, Information; any other word is a UI5 look (emphasized ...).
 * @example Then I expect that the button "Save" is "disabled"
 * @example Then I expect that the 2. row is "selected"
 * @example Then I expect that "Email" is "Error"
 */
define(Then, { before: "I expect that ", after: " is {string}" }, async ({ ui5 }, ref, state) => {
	const inputish = /^(error|warning|success|information|editable|read ?only)$/i.test(state) && ref.target.kind === "text";
	const target = await resolve(ui5, ref, { input: inputish, strict: true });
	await expect.poll(() => stateOf(target, state), { message: `${ref.describe} is ${state}` }).toBe(true);
});

/** Value of an input, or the shown text of a Select. @example Then the value of "Name" is "Jane Doe" */
define(Then, { before: "the value of ", after: " is {string}" }, async ({ ui5 }, ref, value) => {
	const input = await resolve(ui5, ref, { input: true, strict: true });
	await expect.poll(() => valueOf(input), { message: `value of ${ref.describe}` }).toBe(value);
});

/**
 * Counts visible elements of a kind. Rows and items count what the table reports (its
 * counter "Products (123)", growing trigger, aria-rowcount), so tables that render only
 * part of their rows count right. @example Then I should see 123 rows at the "table"
 */
for (const location of LOCATIONS) {
	const step = async ({ ui5 }, n, words, ...args) => {
		const root = await locate(ui5, location.parse(args));
		const word = words.replace(/(xes|ches|shes|sses)$/, (m) => m.slice(0, -2)).replace(/s$/, "");
		if (/^(row|item|listitem)$/i.test(word)) {
			// what the table reports: its counter, growing trigger or aria-rowcount, else rendered rows
			await expect.poll(() => rowCount(root), { message: `${n} ${words}` }).toBe(n);
			return;
		}
		await expect(ofKind(root, word), `${n} ${words}`).toHaveCount(n);
	};
	Object.defineProperty(step, "length", { value: 3 + location.size }); // for playwright-bdd's argument check
	Then(`I should see {int} {word}${location.expr}`, step);
}

/**
 * Waits until some row of the table has all the expected cells (by column header, the cell
 * contains the text) and, if given, the highlight. Which row does not matter.
 */
async function expectSomeRow(table, expected) {
	const wanted = Object.entries(expected).filter(([k, v]) => k !== "$row" && v !== "");
	const columns = {};
	for (const [key] of wanted.filter(([k]) => k !== "$highlight")) {
		columns[key] = await columnIndex(table, key);
	}
	const describe = wanted.map(([k, v]) => `${k}: ${v}`).join(", ");
	await expect.poll(() => rows(table).evaluateAll((els, { wanted, columns }) => els.some((row) => {
		const cells = [...row.children].filter((c) => c.matches("[role=gridcell], td:not(.sapMListTblHighlightCell):not(.sapMListTblNavigatedCell):not(.sapMListTblSelCol):not(.sapMListTblDummyCell)"));
		return wanted.every(([key, value]) => key === "$highlight"
			? !!row.querySelector(`.sapMLIBHighlight${value}`)
			: (cells[columns[key]]?.innerText || "").includes(value));
	}), { wanted, columns }), { message: `a row with ${describe}` }).toBe(true);
}

/**
 * Rows like these exist: each line is found in some row, cells by column header (the cell
 * contains the text). $row pins the line to that row (1-based); $highlight checks the row's
 * highlight (Error, Warning, Success, Information). "the" is optional.
 * @example
 *   Then I should see rows
 *     | Product           | Price  |
 *     | Notebook Basic 15 | 956.00 |
 */
for (const location of LOCATIONS.slice(0, 2)) {
	const step = async ({ ui5 }, ...args) => {
		const dataTable = args.pop();
		const root = await locate(ui5, location.parse(args));
		const table = (await root.locator("[role=grid], [role=treegrid], table").locator("visible=true").count())
			? root.locator("[role=grid], [role=treegrid], table").locator("visible=true").first()
			: root;
		for (const expected of dataTable.hashes()) {
			if (!expected.$row) {
				await expectSomeRow(table, expected);
				continue;
			}
			const row = rows(table).nth(Number(expected.$row) - 1);
			for (const [key, value] of Object.entries(expected)) {
				if (key === "$row" || value === "") {
					continue;
				}
				if (key === "$highlight") {
					await expect(row.locator(`.sapMLIBHighlight${value}`), `row ${expected.$row} highlight`).toHaveCount(1);
					continue;
				}
				const cell = cells(row).nth(await columnIndex(table, key));
				await expect(cell, `row ${expected.$row}, column "${key}"`).toContainText(value);
			}
		}
	};
	Object.defineProperty(step, "length", { value: 2 + location.size }); // fixtures, location, data table
	Then(`I should see (the )rows${location.expr}`, step);
}


/** The first visible table in root, or root itself when it is one. */
async function tableIn(root) {
	const tables = root.locator("[role=grid], [role=treegrid], table").locator("visible=true");
	return (await tables.count()) ? tables.first() : root;
}

/**
 * Visible column headers, in order. With a device in the first column, each row is checked
 * at that window size (phone, tablet, desktop; responsive tables move columns into a pop-in
 * on small screens), and the window size is restored afterwards. Empty cells are ignored.
 * @example
 *   Then I should see the columns
 *     | Desktop | Product | Supplier | Price |
 *     | Phone   | Product | Price    |       |
 */
for (const location of LOCATIONS.slice(0, 2)) {
	const step = async ({ ui5, page }, ...args) => {
		const dataTable = args.pop();
		const devices = Object.fromEntries(Object.entries(ui5.deviceSizes).map(([k, v]) => [k.toLowerCase(), v]));
		const original = page.viewportSize();
		try {
			for (const row of dataTable.raw()) {
				const device = devices[row[0].trim().toLowerCase()];
				if (device) {
					await page.setViewportSize(device);
					await waitForSettled(page);
				}
				const expected = (device ? row.slice(1) : row).map((c) => c.trim()).filter(Boolean);
				const table = await tableIn(await locate(ui5, location.parse(args)));
				await expect.poll(async () => (await table.locator("[role=columnheader]:visible, th:visible").allInnerTexts())
					.map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean),
				{ message: `columns${device ? " on a " + row[0].trim() : ""}` }).toEqual(expected);
			}
		} finally {
			if (original) {
				await page.setViewportSize(original);
				await waitForSettled(page);
			}
		}
	};
	Object.defineProperty(step, "length", { value: 2 + location.size }); // fixtures, location, data table
	Then(`I should see the columns${location.expr}`, step);
}

// --- page -------------------------------------------------------------------------

/** @example Then the URL should contain "filter=open" */
Then("the URL should contain {string}", async ({ page }, part) => {
	await expect.poll(() => decodeURIComponent(decodeURIComponent(page.url()))).toContain(part);
});

/** Uncaught JavaScript errors since the site was opened. @example Then no errors occurred */
Then("no errors occurred", async ({ ui5 }) => {
	expect(ui5.errors.map((e) => e.message), "uncaught page errors").toEqual([]);
});

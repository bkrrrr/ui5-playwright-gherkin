// Steps that check: <verb> <target><location>. They wait (up to the expect timeout) for
// what they expect.
//
// Made only of the public API (../api.js), as your own steps would be: see docs/api.md.

import { expect } from "#expect";
import { AnyWithText, INPUT_STATES, SEEABLE_TARGETS, TABLE_LOCATIONS, defineSentence, nestedStep } from "../api.js";

/** States of inputs: on a bare text (`"Email" is "Error"`) they mean the input with that label. */
const INPUT_STATE = new RegExp(`^(${INPUT_STATES.join("|").replace(/ /g, " ?")})$`, "i");

/** "rows" -> "row", "boxes" -> "box": the kind of a count. */
const singular = (words) => words.replace(/(xes|ches|shes|sses)$/, (m) => m.slice(0, -2)).replace(/s$/, "");

/**
 * A step with a data table: when its check fails, the error lists the table's lines, in every runner (Playwright's
 * report, Abnamo's results in the browser and in Node). In a Playwright test the table is also a nested step of
 * its own, so the report shows the lines it checks when the check passes too.
 */
const showingTable = (dataTable, check) => {
	const lines = dataTable.raw().map((cells) => `| ${cells.join(" | ")} |`);
	return nestedStep(`expected: ${lines.join(" ")}`, async () => {
		try {
			await check();
		} catch (error) {
			throw new Error(`${error.message}\n\nexpected:\n${lines.join("\n")}`, { cause: error });
		}
	});
};

/** Registers the Then steps with a Then from playwright-bdd or any Cucumber. */
export function thenSteps({ Then }) {
	/**
	 * @example Then I should see the button "Save" at the "page footer"
	 * @example Then I should see the text "Saved" at the "message toast"
	 * @example Then I should see a dialog
	 */
	defineSentence(Then, "I should see <target>", async (fixtures, target) => {
		await target.find();
	}, { targets: SEEABLE_TARGETS });

	/** @example Then I should not see the button "Save" @example Then I should not see a dialog */
	defineSentence(Then, "I should not see <target>", async (fixtures, target) => {
		await expect.poll(() => target.isVisible(), { message: `${target} is not visible` }).toBe(false);
	}, { targets: SEEABLE_TARGETS });

	/**
	 * States: STATES of src/vocabulary/state.js; value states Error, Warning ...; any other word is a UI5 look.
	 * @example Then I expect that the button "Save" is "disabled"
	 * @example Then I expect that the 2. row is "selected"
	 * @example Then I expect that "Email" is "Error"
	 */
	defineSentence(Then, "I expect that <target> is {string}", async ({ ui5 }, target, state) => {
		const ofInput = target.target instanceof AnyWithText && INPUT_STATE.test(state);
		const found = ofInput ? target.findField({ strict: true }) : target.find({ strict: true });
		const element = ui5.stateOf(await found);
		await expect.poll(() => element.is(state), { message: `${target} is ${state}` }).toBe(true);
	});

	/** Value of an input, or the shown text of a Select. @example Then the value of "Name" is "Jane Doe" */
	defineSentence(Then, "the value of <target> is {string}", async ({ ui5 }, target, value) => {
		const field = await target.findField({ strict: true });
		// as a user reads it: UI5 puts a no-break space between amount and currency ("90.00 EUR")
		const plain = (text) => String(text ?? "").replace(/\s+/g, " ").trim();
		await expect.poll(async () => plain(await ui5.valueOf(field)), { message: `value of ${target}` }).toBe(plain(value));
	});

	/**
	 * Counts visible elements of a kind. Rows are the line items, or the table's total when not all of them are
	 * loaded (title "Products (123)", growing trigger, aria-rowcount). Fails when the title has a smaller number
	 * than there are line items. @example Then I should see 123 rows at the "table"
	 */
	defineSentence(Then, "I should see {int} {word}<location>", async ({ ui5 }, where, n, words) => {
		const root = await where.root();
		// the title's number may come after the rows: an error is not the end yet
		const count = () => ui5.count(singular(words), root).catch((error) => error.message);
		await expect.poll(count, { message: `${n} ${words}` }).toBe(n);
	});

	/**
	 * Rows like these exist: each line matches some row, wherever it is (by column header, the
	 * cell contains the text; empty cells are not checked). $row pins a line to that row (1-based),
	 * $highlight checks the row's highlight. "the" is optional.
	 * @example
	 *   Then I should see rows
	 *     | Product           | Price  |
	 *     | Notebook Basic 15 | 956.00 |
	 */
	defineSentence(Then, "I should see (the )rows<location>", async ({ ui5 }, where, dataTable) => {
		const table = await ui5.table(await where.root());
		ui5.stepParts = dataTable.hashes().length; // one check per row
		await showingTable(dataTable, async () => {
			for (const expected of dataTable.hashes()) {
				if (expected.$row) {
					await table.expectRow(Number(expected.$row), expected);
				} else {
					await table.expectSomeRow(expected);
				}
			}
		});
	}, { locations: TABLE_LOCATIONS, dataTable: true });

	/**
	 * Visible column headers, in order. A first column phone/tablet/desktop checks each line at
	 * that window size (responsive tables move columns into a pop-in on small screens); the
	 * window size is restored afterwards. Empty cells are ignored.
	 * @example
	 *   Then I should see the columns
	 *     | Desktop | Product | Supplier | Price |
	 *     | Phone   | Product | Price    |       |
	 */
	defineSentence(Then, "I should see the columns<location>", async ({ ui5, page }, where, dataTable) => {
		const original = page.viewportSize();
		ui5.stepParts = dataTable.raw().length; // one check per line, each in its window size
		await showingTable(dataTable, async () => {
			try {
				for (const line of dataTable.raw()) {
					const size = ui5.deviceSize(line[0]);
					if (size) {
						await ui5.resize(size);
					}
					const expected = (size ? line.slice(1) : line).map((cell) => cell.trim()).filter(Boolean);
					const table = await ui5.table(await where.root());
					const message = size ? `columns on a ${line[0].trim()}` : "columns";
					await expect.poll(() => table.visibleColumns(), { message }).toEqual(expected);
				}
			} finally {
				if (original) {
					await ui5.resize(original);
				}
			}
		});
	}, { locations: TABLE_LOCATIONS, dataTable: true });

	/** @example Then the URL should contain "filter=open" */
	Then("the URL should contain {string}", async ({ page }, part) => {
		await expect.poll(() => decodeURIComponent(decodeURIComponent(page.url()))).toContain(part);
	});

	/** Uncaught JavaScript errors since the site was opened. @example Then no errors occurred */
	Then("no errors occurred", async ({ ui5 }) => {
		expect(ui5.errors.map((error) => error.message), "uncaught page errors").toEqual([]);
	});
}

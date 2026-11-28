// Steps that check: <verb> <target><location>. They wait (up to the expect timeout) for
// what they expect.

import { expect } from "#expect";
import { defineSentence } from "../grammar/Sentence.js";
import { AtArea, PageScope } from "../grammar/Location.js";
import { AnyTarget, TARGETS, TextTarget } from "../grammar/Target.js";
import { ControlKind } from "../find/ControlKind.js";
import { ElementState } from "../state/ElementState.js";
import { Table } from "../table/Table.js";

/** Rows, counts and columns of a table take no target, and only the page or an area. */
const PAGE_OR_AREA = [PageScope, AtArea];

/** Registers the Then steps with a Then from playwright-bdd, sandbox-playwright-gherkin or any Cucumber. */
export function thenSteps({ Then }) {
	/**
	 * @example Then I should see the button "Save" at the "page footer"
	 * @example Then I should see the text "Saved" at the "message toast"
	 * @example Then I should see a dialog
	 */
	defineSentence(Then, "I should see <target>", async (fixtures, target) => {
		await target.resolve();
	}, { targets: [...TARGETS, AnyTarget] });

	/** @example Then I should not see the button "Save" @example Then I should not see a dialog */
	defineSentence(Then, "I should not see <target>", async (fixtures, target) => {
		await expect.poll(() => target.isVisible(), { message: `${target} is not visible` }).toBe(false);
	}, { targets: [...TARGETS, AnyTarget] });

	/**
	 * States: see ElementState.STATES; value states Error, Warning ...; any other word is a UI5 look.
	 * @example Then I expect that the button "Save" is "disabled"
	 * @example Then I expect that the 2. row is "selected"
	 * @example Then I expect that "Email" is "Error"
	 */
	defineSentence(Then, "I expect that <target> is {string}", async (fixtures, target, state) => {
		// states of inputs (Error, read only ...) on a bare text mean the input with that label
		const ofInput = target.target instanceof TextTarget && /^(error|warning|success|information|editable|read ?only)$/i.test(state);
		const element = new ElementState(await target.resolve({ input: ofInput, strict: true }));
		await expect.poll(() => element.is(state), { message: `${target} is ${state}` }).toBe(true);
	});

	/** Value of an input, or the shown text of a Select. @example Then the value of "Name" is "Jane Doe" */
	defineSentence(Then, "the value of <target> is {string}", async (fixtures, target, value) => {
		const input = new ElementState(await target.resolve({ input: true, strict: true }));
		// as a user reads it: UI5 puts a no-break space between amount and currency ("90.00 EUR")
		const plain = (text) => String(text ?? "").replace(/\s+/g, " ").trim();
		await expect.poll(async () => plain(await input.value()), { message: `value of ${target}` }).toBe(plain(value));
	});

	/**
	 * Counts visible elements of a kind. Rows and items count what the table reports (its counter
	 * "Products (123)", growing trigger, aria-rowcount), so tables that render only part of their
	 * rows count right. @example Then I should see 123 rows at the "table"
	 */
	defineSentence(Then, "I should see {int} {word}<location>", async (fixtures, where, n, words) => {
		const root = await where.root();
		const singular = words.replace(/(xes|ches|shes|sses)$/, (m) => m.slice(0, -2)).replace(/s$/, "");
		const kind = ControlKind.of(singular);
		if (kind.isRow) {
			await expect.poll(() => Table.count(root), { message: `${n} ${words}` }).toBe(n);
		} else {
			await expect(kind.all(root), `${n} ${words}`).toHaveCount(n);
		}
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
	defineSentence(Then, "I should see (the )rows<location>", async (fixtures, where, dataTable) => {
		const table = await Table.in(await where.root());
		for (const expected of dataTable.hashes()) {
			if (expected.$row) {
				await table.expectRow(Number(expected.$row), expected);
			} else {
				await table.expectSomeRow(expected);
			}
		}
	}, { locations: PAGE_OR_AREA, dataTable: true });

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
		try {
			for (const line of dataTable.raw()) {
				const size = ui5.deviceSize(line[0]);
				if (size) {
					await ui5.resize(size);
				}
				const expected = (size ? line.slice(1) : line).map((cell) => cell.trim()).filter(Boolean);
				const table = await Table.in(await where.root());
				const message = size ? `columns on a ${line[0].trim()}` : "columns";
				await expect.poll(() => table.visibleColumns(), { message }).toEqual(expected);
			}
		} finally {
			if (original) {
				await ui5.resize(original);
			}
		}
	}, { locations: PAGE_OR_AREA, dataTable: true });

	/** @example Then the URL should contain "filter=open" */
	Then("the URL should contain {string}", async ({ page }, part) => {
		await expect.poll(() => decodeURIComponent(decodeURIComponent(page.url()))).toContain(part);
	});

	/** Uncaught JavaScript errors since the site was opened. @example Then no errors occurred */
	Then("no errors occurred", async ({ ui5 }) => {
		expect(ui5.errors.map((error) => error.message), "uncaught page errors").toEqual([]);
	});
}

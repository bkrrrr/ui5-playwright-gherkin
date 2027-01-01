// Tables and lists as a user reads them: data rows, cells by column header, how many rows
// the table says it has, and which columns are visible.

import { expect } from "#expect";
import { DEFAULT_TIMEOUT, sleep } from "../find/Finder.js";

const TABLES = "[role=grid], [role=treegrid], table";
/** What has rows to count: tables, and lists and trees too. */
const ROW_CONTAINERS = "[role=grid], [role=treegrid], [role=list], [role=tree], table";
/**
 * Rows that are not data: header rows, "no data", the growing trigger, pop-in sub rows, and sap.ui.table's
 * rows without data (its empty rows, and all rows while it shows "No data": its data has not come yet).
 */
const NOT_DATA = ":not(.sapMListTblHeader):not(.sapMListNoData):not(.sapMGrowingListTrigger)" +
	":not(.sapMListTblSubRow):not(.sapUiTableColHdrTr):not(.sapUiTableRowHidden):not(.sapUiTableEmpty *)";
/** Cells of a row, without UI5's helper cells (highlight, navigation, selection), whatever
 * their role: the selection cell is a gridcell too. */
const HELPER_CELLS = ":not(.sapMListTblHighlightCell):not(.sapMListTblNavigatedCell):not(.sapMListTblSelCol):not(.sapMListTblDummyCell)";
const CELLS = `:scope > [role=gridcell]${HELPER_CELLS}, :scope > td${HELPER_CELLS}`;
/** Column headers, without the header cells of those helpers: positions must match CELLS. */
const HELPER_HEADERS = ":not(.sapMListTblHighlightCol):not(.sapMListTblNavigatedCol):not(.sapMListTblSelCol):not(.sapMListTblDummyCell)";
const HEADERS = `[role=columnheader]:visible${HELPER_HEADERS}, th:visible${HELPER_HEADERS}`;

export class Table {
	/** Data rows of the tables and lists in root, or of root itself. */
	static rows(root) {
		const rowSelectors = ["[role=row]", "tbody > tr", "[role=listitem]", "[role=option]", "[role=treeitem]", "ul.sapMListUl > li"];
		return root.locator(rowSelectors.map((s) => s + NOT_DATA).join(", "))
			.filter({ hasNot: root.page().locator("[role=columnheader]") })
			.locator("visible=true");
	}

	/** The first visible table in root, or root itself when there is none inside. */
	static async in(root) {
		const tables = root.locator(TABLES).locator("visible=true");
		return new Table((await tables.count()) ? tables.first() : root);
	}

	/**
	 * How many rows the tables in root have, read like a user reads it: the counter in the
	 * title ("Products (123)"), the growing trigger ("More [ 20 / 123 ]"), aria-rowcount
	 * (tables that render only visible rows, like sap.ui.table), else the rendered rows.
	 */
	static async count(root) {
		const reported = await root.evaluate((rootElement, containers) => {
			const own = rootElement.matches(containers) ? [rootElement] : [...rootElement.querySelectorAll(containers)];
			const tables = own.filter((t) => t.getClientRects().length && !own.some((o) => o !== t && o.contains(t)) &&
				!t.closest(".sapMPopover, .sapMDialog, .sapMSltPicker, .sapMComboBoxBasePicker"));
			if (!tables.length) {
				return null;
			}
			const toNumber = (match) => Number(match[1].replace(/[^\d]/g, ""));
			let total = 0;
			for (const table of tables) {
				const box = table.closest(".sapMList, .sapMListBase, .sapUiTable, .sapUiTableCnt") || table.parentElement;
				// innerText of a hidden element is still its text: only what is rendered counts
				const shown = (el) => el && el.getClientRects().length ? el : null;
				const TITLES = ".sapMListHdr, .sapMListHdrTBar, .sapUiTableHdr, .sapUiTableExt, [role=toolbar]";
				// The title is the table's own, or a toolbar just above it in a wrapper (a SmartTable's)
				let title = [...box.querySelectorAll(TITLES)].find(shown);
				const FOLLOWING = 4; // Node.DOCUMENT_POSITION_FOLLOWING: the table comes after it
				for (let wrapper = box.parentElement, level = 0; !title && wrapper && level < 3; level++) {
					title = [...wrapper.querySelectorAll(TITLES)].find((el) => shown(el) && !box.contains(el) &&
						(el.compareDocumentPosition(box) & FOLLOWING) && !el.closest(containers));
					wrapper = wrapper.parentElement;
				}
				// "Cart (3)" on a button beside the title counts something else
				const buttons = [...title?.querySelectorAll("button, [role=button]") ?? []].filter(shown);
				const text = buttons.reduce((rest, button) => rest.replace(button.innerText, ""), title?.innerText ?? "");
				const counter = text.match(/\((\d[\d,.\s]*)\)/);
				const trigger = shown(box?.querySelector(".sapMGrowingListTrigger"))?.innerText.match(/\/\s*(\d[\d,.]*)\s*\]/);
				if (counter) {
					total += toNumber(counter);
				} else if (trigger) {
					total += toNumber(trigger);
				} else if (table.hasAttribute("aria-rowcount") && Number(table.getAttribute("aria-rowcount")) >= 0) {
					const headerRows = [...table.querySelectorAll("[role=row]")]
						.filter((row) => row.querySelector("[role=columnheader]"))
						.reduce((max, row) => Math.max(max, Number(row.getAttribute("aria-rowindex") || 1)), 0);
					total += Number(table.getAttribute("aria-rowcount")) - headerRows;
				} else {
					return null; // count the rendered rows instead
				}
			}
			return total;
		}, ROW_CONTAINERS);
		return reported ?? Table.rows(root).count();
	}

	/** @param {import("@playwright/test").Locator} locator  a table, or an element containing rows */
	constructor(locator) {
		this.locator = locator;
	}

	rows() {
		return Table.rows(this.locator);
	}

	/** Cells of a row, in column order. */
	static cells(row) {
		return row.locator(CELLS);
	}

	/** Index (0-based) of the column with this header text, exact first, then containing it. */
	async columnIndex(header, { timeout = DEFAULT_TIMEOUT } = {}) {
		let texts;
		const deadline = Date.now() + timeout;
		do {
			texts = await this.headerTexts();
			const exact = texts.findIndex((t) => t === header);
			const index = exact >= 0 ? exact : texts.findIndex((t) => t.includes(header));
			if (index >= 0) {
				return index;
			}
			await sleep(100);
		} while (Date.now() < deadline);
		throw new Error(`column "${header}" not found, columns are: ${texts.join(" | ")}`);
	}

	/** Visible column headers, in order, without empty ones. */
	async visibleColumns() {
		return (await this.headerTexts()).filter(Boolean);
	}

	/**
	 * The text a user sees in each column header, in order ("" for a header without one). Text
	 * that is there only for screen readers (no area, or clipped away, like "Row Actions" over the
	 * navigation arrows) is left out.
	 */
	async headerTexts() {
		return this.locator.locator(HEADERS).evaluateAll((headers) => headers.map((header) => {
			const hidden = (el) => {
				const box = el.getBoundingClientRect();
				const style = el.ownerDocument.defaultView.getComputedStyle(el);
				// display: contents has no box of its own, its children show (wrapping sap.m.Label)
				return style.display !== "contents" && (box.width <= 1 || box.height <= 1 ||
					/^rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)$/.test(style.clip));
			};
			let text = /** @type {HTMLElement} */ (header).innerText;
			for (const el of header.querySelectorAll("*")) {
				if (hidden(el) && !(el.parentElement !== header && hidden(el.parentElement))) {
					text = text.replace(/** @type {HTMLElement} */ (el).innerText, "");
				}
			}
			return text.replace(/\s+/g, " ").trim();
		}));
	}

	/**
	 * Checks that the n-th (1-based) row has the expected cells (by column header, the cell
	 * contains the text) and, for "$highlight", that highlight. Empty values are not checked.
	 */
	async expectRow(n, expected) {
		const row = this.rows().nth(n - 1);
		for (const [column, value] of Object.entries(expected)) {
			if (column === "$row" || value === "") {
				continue;
			}
			if (column === "$highlight") {
				await expect(row.locator(`.sapMLIBHighlight${value}`), `row ${n} highlight`).toHaveCount(1);
				continue;
			}
			const cell = Table.cells(row).nth(await this.columnIndex(column));
			await expect(cell, `row ${n}, column "${column}"`).toContainText(value);
		}
	}

	/** Waits until some row, wherever it is, has the expected cells (and highlight). */
	async expectSomeRow(expected) {
		const wanted = Object.entries(expected).filter(([column, value]) => column !== "$row" && value !== "");
		const columns = {};
		for (const [column] of wanted.filter(([column]) => column !== "$highlight")) {
			columns[column] = await this.columnIndex(column);
		}
		const matchesSomeRow = () => this.rows().evaluateAll((rows, { wanted, columns, CELLS }) => rows.some((row) => {
			const cells = [...row.children].filter((cell) => cell.matches(CELLS.replaceAll(":scope > ", "")));
			return wanted.every(([column, value]) => column === "$highlight"
				? !!row.querySelector(`.sapMLIBHighlight${value}`)
				: (cells[columns[column]]?.innerText || "").includes(value));
		}), { wanted, columns, CELLS });
		const describe = wanted.map(([column, value]) => `${column}: ${value}`).join(", ");
		await expect.poll(matchesSomeRow, { message: `a row with ${describe}` }).toBe(true);
	}
}

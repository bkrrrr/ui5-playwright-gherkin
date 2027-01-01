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
const ROWS = ["[role=row]", "tbody > tr", "[role=listitem]", "[role=option]", "[role=treeitem]", "ul.sapMListUl > li"]
	.map((row) => row + NOT_DATA);
/** Cells of a row, without UI5's helper cells (highlight, navigation, selection), whatever
 * their role: the selection cell is a gridcell too. */
const HELPER_CELLS = ":not(.sapMListTblHighlightCell):not(.sapMListTblNavigatedCell):not(.sapMListTblSelCol):not(.sapMListTblDummyCell)";
const CELLS = `:scope > [role=gridcell]${HELPER_CELLS}, :scope > td${HELPER_CELLS}`;
/** Column headers, without the header cells of those helpers: positions must match CELLS. */
const HELPER_HEADERS = ":not(.sapMListTblHighlightCol):not(.sapMListTblNavigatedCol):not(.sapMListTblSelCol):not(.sapMListTblDummyCell)";
const HEADERS = `[role=columnheader]:visible${HELPER_HEADERS}, th:visible${HELPER_HEADERS}`;

/**
 * In the page: what each table in an element says about its number of rows.
 * @param {Element} root
 * @param {{ containers: string, rows: string }} selectors
 * @returns {{ title?: string, number?: number, lines: number, total?: number, hasMore: boolean }[]}
 *   number: the one in the title; lines: the line items there are; total: what the table itself says;
 *   hasMore: there can be more rows than these lines
 */
function readCounts(root, { containers, rows }) {
	const BARS = ".sapMListHdr, .sapMListHdrTBar, .sapUiTableHdr, .sapUiTableExt, [role=toolbar]";
	const TITLES = ".sapMTableTitle, .sapMTitle, .sapMListHdrText, .sapUiTableHdr, [role=heading], h1, h2, h3, h4, h5, h6";
	const GROUPS = ".sapMGHLI, .sapUiTableGroupHeaderRow, .sapUiTableSummaryRow";
	// innerText of a hidden element is still its text: only what is rendered counts
	const shown = (element) => element.getClientRects().length > 0;
	const FOLLOWING = 4; // Node.DOCUMENT_POSITION_FOLLOWING
	const isBefore = (one, other) => Boolean(one.compareDocumentPosition(other) & FOLLOWING);
	const toNumber = (match) => match ? Number(match[1].replace(/[^\d]/g, "")) : undefined;

	const all = root.matches(containers) ? [root] : [...root.querySelectorAll(containers)];
	const inAnother = (table) => all.some((other) => other !== table && other.contains(table));
	const tables = all.filter((table) => shown(table) && !inAnother(table) &&
		!table.closest(".sapMPopover, .sapMDialog, .sapMSltPicker, .sapMComboBoxBasePicker"));

	const boxOf = (table) => table.closest(".sapMList, .sapMListBase, .sapUiTable, .sapUiTableCnt") || table.parentElement;

	/** The table's own title bar, or the one just above it in a wrapper (a SmartTable's). */
	const barOf = (table) => {
		const box = boxOf(table);
		const own = [...box.querySelectorAll(BARS)].find(shown);
		if (own) return own;
		let wrapper = box.parentElement;
		for (let level = 0; wrapper && level < 3; wrapper = wrapper.parentElement, level++) {
			const above = [...wrapper.querySelectorAll(BARS)].find((bar) => shown(bar) && !bar.closest(containers) &&
				isBefore(bar, box) && !tables.some((other) => isBefore(bar, other) && isBefore(other, table)));
			if (above) return above;
		}
		return null;
	};

	const titleOf = (table) => {
		const isTree = table.matches("[role=tree], [role=treegrid]"); // its open nodes are rows too
		const bar = isTree ? null : barOf(table);
		if (!bar) return undefined;
		const title = bar.matches(TITLES) ? bar : [...bar.querySelectorAll(TITLES)].find(shown);
		return /** @type {HTMLElement | undefined} */ (title)?.innerText.replace(/\s+/g, " ").trim();
	};

	const linesOf = (table) => {
		const lines = [...table.querySelectorAll(rows)].filter((row) => shown(row) && !row.matches(GROUPS) &&
			!row.querySelector("[role=columnheader]") && !table.contains(row.parentElement.closest(rows)));
		// sap.ui.table has a row once more for its fixed columns
		return new Set(lines.map((row) => row.getAttribute("aria-rowindex") ?? row)).size;
	};

	const totalOf = (table) => {
		const trigger = [...boxOf(table).querySelectorAll(".sapMGrowingListTrigger")].find(shown);
		const loaded = toNumber(/** @type {HTMLElement | undefined} */ (trigger)?.innerText.match(/\/\s*(\d[\d,.]*)\s*\]/));
		const reported = Number(table.getAttribute("aria-rowcount") ?? -1);
		if (loaded !== undefined || reported < 0) return loaded;
		const headers = [...table.querySelectorAll("[role=row]")].filter((row) => row.querySelector("[role=columnheader]"));
		return reported - Math.max(0, ...headers.map((row) => Number(row.getAttribute("aria-rowindex") || 1)));
	};

	const hasMore = (table, lines, total) => {
		const MODEL_LIMIT = 100; // what a UI5 model gives a list without paging at most, unless the app sets another
		const loadsByScrolling = lines > 0 && boxOf(table).querySelector(".sapMGrowingList") !== null;
		return total > lines || loadsByScrolling || lines >= MODEL_LIMIT;
	};

	return tables.map((table) => {
		const title = titleOf(table);
		// "Products (123)", or "Products (2/123)" with two of them selected
		const number = toNumber(title?.match(/\((?:\d[\d,.\s]*\/\s*)?(\d[\d,.\s]*)\)/));
		const lines = linesOf(table), total = totalOf(table);
		return { title, number, lines, total, hasMore: hasMore(table, lines, total) };
	});
}

export class Table {
	/** Data rows of the tables and lists in root, or of root itself. */
	static rows(root) {
		return root.locator(ROWS.join(", "))
			.filter({ hasNot: root.page().locator("[role=columnheader]") })
			.locator("visible=true");
	}

	/** The first visible table in root, or root itself when there is none inside. */
	static async in(root) {
		const tables = root.locator(TABLES).locator("visible=true");
		return new Table((await tables.count()) ? tables.first() : root);
	}

	/**
	 * How many rows the tables in root have: the line items, or the total when not all of them are loaded (the
	 * number in the title "Products (123)", the growing trigger "More [ 20 / 123 ]", aria-rowcount). UI5 renders
	 * the title and the rows independently: an error while they contradict each other, for good if the app is wrong.
	 */
	static async count(root) {
		const tables = await root.evaluate(readCounts, { containers: ROW_CONTAINERS, rows: ROWS.join(", ") });
		if (!tables.length) {
			return Table.rows(root).count();
		}
		return tables.reduce((sum, { title, number, lines, total, hasMore }) => {
			if (number < lines || (number > lines && !hasMore)) {
				throw new Error(`the title "${title}" says ${number}, but there are ${lines} rows`);
			}
			return sum + (number ?? total ?? lines);
		}, 0);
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

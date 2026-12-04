// A check for how many rows a table has, offered when the user checks something in or at a table
// (a row, a cell, the table's title "Products (2)"): `Then I should see 2 rows`.
//
// The number is what the step itself will count (Table.count on the page, the counter in the
// title, the growing trigger, aria-rowcount, else the rendered rows), so the check replays.

import { Table } from "../table/Table.js";

/** A table, list or tree, with its title and toolbar. */
const TABLE_BOX = ".sapMList, .sapMListBase, .sapUiTable, .sapUiTableCnt, [role=grid], [role=treegrid], [role=list], [role=tree], table";

/**
 * @param {import("../page/Ui5Page.js").Ui5Page} ui5
 * @param {{ evaluate: Function }} element  a Playwright Locator or ElementHandle (or one with its API)
 * @returns {Promise<string | null>} the step, or null when the element is not in or at a table
 */
export async function countCheck(ui5, element) {
	const inTable = await element.evaluate((el, box) => Boolean(el.closest(box)), TABLE_BOX);
	if (!inTable) return null;
	const n = await Table.count(await ui5.scope());
	return `Then I should see ${n} ${n === 1 ? "row" : "rows"}`;
}

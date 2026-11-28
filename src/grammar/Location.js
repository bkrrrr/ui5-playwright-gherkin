// Where a step looks. Every location works with every verb and target:
//
//   (nothing)              PageScope   the open dialog/popover, else the area looked at, else the page
//   at the "page footer"   AtArea      a named area, or a region by its title
//   in the 2. row          InNthRow    a row of the table or list in view
//   in the row "HT-1000"   InRowWith   the row that contains the text

import { ControlKind } from "../find/ControlKind.js";
import { Finder } from "../find/Finder.js";
import { Table } from "../table/Table.js";

export class PageScope {
	static expression = "";
	static fromArgs() {
		return new PageScope();
	}

	toString() {
		return "";
	}

	/** @param {import("../page/Ui5Page.js").Ui5Page} ui5 */
	async root(ui5) {
		return ui5.scope();
	}
}

export class AtArea {
	static expression = " at the {string}";
	static fromArgs([name]) {
		return new AtArea(name);
	}

	constructor(name) {
		this.name = name;
	}

	toString() {
		return ` at the "${this.name}"`;
	}

	async root(ui5) {
		return ui5.area(this.name);
	}
}

export class InNthRow {
	static expression = " in the {int}. row";
	static fromArgs([n]) {
		return new InNthRow(n);
	}

	constructor(n) {
		this.n = n;
	}

	toString() {
		return ` in the ${this.n}. row`;
	}

	async root(ui5) {
		return ControlKind.of("row").nth(await ui5.scope(), this.n);
	}
}

export class InRowWith {
	static expression = " in the row {string}";
	static fromArgs([text]) {
		return new InRowWith(text);
	}

	constructor(text) {
		this.text = text;
	}

	toString() {
		return ` in the row "${this.text}"`;
	}

	async root(ui5) {
		const rowsWithText = Table.rows(await ui5.scope()).filter({ hasText: this.text });
		// Table rows first: an input's tokens and other list items are rows too, but a filter
		// token "=4,137" is not the row of travel 4,137
		const tableRows = rowsWithText.and(ui5.page.locator("[role=row], tr"));
		return Finder.first([tableRows, rowsWithText], { what: `row "${this.text}"` });
	}
}

/** The locations every verb takes. */
export const LOCATIONS = [PageScope, AtArea, InNthRow, InRowWith];

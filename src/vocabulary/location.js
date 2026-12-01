// <location>: where a step looks. Every location works with every verb and target:
//
//   (nothing)              InScope           the open dialog/popover, else the area looked at, else the page
//   at the "page footer"   AtArea            a named area (src/vocabulary/area.js), or a region by its title
//   in the 2. row          InRowAt           a row of the table or list in view
//   in the row "HT-1000"   InRowContaining   the row that contains the text
//
// Every location class has the same shape:
//   static expression            its Cucumber expression, put after the target (with its leading space)
//   static fromArgs(values)      the location from the expression's values
//   toString()                   as written in a step: ` at the "page footer"` (or "")
//   root(ui5)                    the element to look in

import { Finder } from "../find/Finder.js";
import { Kind } from "../find/Kind.js";
import { Table } from "../table/Table.js";
import { quote } from "./target.js";

/** @typedef {import("../page/Ui5Page.js").Ui5Page} Ui5Page */

/** No location: the open dialog or popover, else the area looked at, else the page. */
export class InScope {
	static expression = "";
	static fromArgs() {
		return new InScope();
	}

	toString() {
		return "";
	}

	/** @param {Ui5Page} ui5 @returns {Promise<import("@playwright/test").Locator>} */
	async root(ui5) {
		return ui5.scope();
	}
}

/** `at the "page footer"`: a named area, or a region by its title. */
export class AtArea {
	static expression = " at the {string}";
	/** @param {[string]} values */
	static fromArgs([name]) {
		return new AtArea(name);
	}

	/** @param {string} name */
	constructor(name) {
		this.name = name;
	}

	toString() {
		return ` at the ${quote(this.name)}`;
	}

	/** @param {Ui5Page} ui5 @returns {Promise<import("@playwright/test").Locator>} */
	async root(ui5) {
		return ui5.findArea(this.name);
	}
}

/** `in the 2. row`: a row of the table or list in scope. */
export class InRowAt {
	static expression = " in the {int}. row";
	/** @param {[number]} values */
	static fromArgs([position]) {
		return new InRowAt(position);
	}

	/** @param {number} position  1-based */
	constructor(position) {
		this.position = position;
	}

	toString() {
		return ` in the ${this.position}. row`;
	}

	/** @param {Ui5Page} ui5 @returns {Promise<import("@playwright/test").Locator>} */
	async root(ui5) {
		return Kind.of("row").findNth(await ui5.scope(), this.position);
	}
}

/** `in the row "HT-1000"`: the row that contains the text. */
export class InRowContaining {
	static expression = " in the row {string}";
	/** @param {[string]} values */
	static fromArgs([text]) {
		return new InRowContaining(text);
	}

	/** @param {string} text */
	constructor(text) {
		this.text = text;
	}

	toString() {
		return ` in the row ${quote(this.text)}`;
	}

	/**
	 * @param {Ui5Page} ui5
	 * @param {{ timeout?: number }} [options]
	 * @returns {Promise<import("@playwright/test").Locator>}
	 */
	async root(ui5, options = {}) {
		const rowsWithText = Table.rows(await ui5.scope()).filter({ hasText: this.text });
		// Table rows first: an input's tokens and other list items are rows too, but a filter
		// token "=4,137" is not the row of travel 4,137
		const tableRows = rowsWithText.and(ui5.page.locator("[role=row], tr"));
		return Finder.findOne([tableRows, rowsWithText], { what: `row ${quote(this.text)}`, ...options });
	}
}

/** The locations every verb takes. */
export const LOCATIONS = [InScope, AtArea, InRowAt, InRowContaining];

/** Locations of whole tables (rows, columns): the page or an area, not a row. */
export const TABLE_LOCATIONS = [InScope, AtArea];

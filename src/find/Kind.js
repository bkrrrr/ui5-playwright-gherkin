// A <kind> of control as a step names it: "button", "row", "tab", "text" ... and how to find one.
// The kinds and their ARIA roles are data in src/vocabulary/kind.js.

import { DEFAULT_TIMEOUT, Finder, MATCH, lookAt, sleep } from "./Finder.js";
import { Table } from "../table/Table.js";
import { INPUT_KINDS, KIND_ROLES, POPUP_KINDS, ROW_KINDS, TEXT_KINDS } from "../vocabulary/kind.js";

/** @typedef {import("@playwright/test").Locator} Locator */
/** @typedef {import("./Finder.js").FindOptions} FindOptions */
/** @typedef {import("../vocabulary/kind.js").AriaRole} AriaRole */

const normalize = (name) => name.toLowerCase().replace(/[^a-z]/g, "");

export class Kind {
	/**
	 * @param {string} name  as written in the step, e.g. "button" or "Rows"
	 * @example Kind.of("button").find(root, "Save")
	 */
	static of(name) {
		return new Kind(name);
	}

	/**
	 * More kinds, or more roles for a known kind, through `extend({ kinds })`.
	 * @param {Record<string, string[]>} [kinds]  kind -> ARIA roles (checked by Playwright when a step runs)
	 */
	static add(kinds = {}) {
		for (const [kind, roles] of Object.entries(kinds)) {
			const key = normalize(kind);
			KIND_ROLES[key] = /** @type {AriaRole[]} */ ([...new Set([...(KIND_ROLES[key] ?? []), ...roles])]);
		}
	}

	/**
	 * All kinds and the roles they stand for, for the step catalog (steps.json "kinds").
	 * @returns {Record<string, string[]>}
	 */
	static roles() {
		return { ...KIND_ROLES, ...Object.fromEntries(TEXT_KINDS.map((kind) => [kind, ["any visible text"]])) };
	}

	/** @param {string} name  as written in the step */
	constructor(name) {
		/** As written in the step: "Buttons". */
		this.name = name;
		/** Lower case letters only: "buttons" -> "buttons", "Menu-Item" -> "menuitem". */
		this.normalized = normalize(name);
		/** Any visible text, not a control: "text", "label" ... */
		this.isText = TEXT_KINDS.includes(this.normalized);
		/** @type {import("../vocabulary/kind.js").AriaRole[]} the ARIA roles it stands for (none for text kinds) */
		this.roles = this.isText ? []
			: /** @type {AriaRole[]} */ (KIND_ROLES[this.normalized] || [this.normalized]);
	}

	/** A popup: without a location it is looked for on the whole page. */
	get isPopup() {
		return POPUP_KINDS.includes(this.normalized.replace(/s$/, ""));
	}

	/** Rows and items are counted as table/list rows. */
	get isRow() {
		return ROW_KINDS.includes(this.normalized);
	}

	/** A user input: `the 2. input` counts inputs. */
	get isInput() {
		return INPUT_KINDS.includes(this.normalized);
	}

	/**
	 * Locators this kind with this text may mean, best first.
	 * @param {Locator} root
	 * @param {string} text
	 * @returns {Locator[]}
	 */
	candidates(root, text) {
		const withText = [root.getByText(text, { exact: true }), ...Finder.asPartialMatch([root.getByText(text)])];
		if (this.isText) {
			return this.normalized === "label" ? [root.getByLabel(text, { exact: true }), ...withText] : withText;
		}
		const namedExactly = this.roles.map((role) => root.getByRole(role, { name: text, exact: true }));
		const namedInPart = this.roles.map((role) => root.getByRole(role, { name: text }));
		// UI5 sometimes does not expose the visible text as accessible name (a tooltip wins):
		// fall back to the element of that role that contains the text
		const containingText = this.roles.map((role) => root.getByRole(role).filter({ hasText: text }));
		// Rows without an exposed ARIA role still count, but text for other kinds must belong to that role.
		const rowText = this.isRow ? [Table.rows(root).filter({ hasText: text })] : [];
		// A row's name is all its cells: `the row "HT-1000"` means the row with a cell that reads so.
		// Found at once, without the second a partial match waits for a better one ("15" for "5"). Asked
		// first: a row (list item) named exactly so shows that text too, while a table row's name never
		// is one cell, and each name asked for makes the page work out the names of all rows (half a second
		// in a long table). Named exactly then still finds a row named only by its aria-label.
		const cell = root.page().getByText(text, { exact: true });
		const rowWithCell = this.isRow ? [Table.rows(root).filter({ has: cell })] : [];
		const partial = Finder.asPartialMatch([...namedInPart, ...containingText]);
		return [...rowWithCell, ...namedExactly, ...partial, ...rowText];
	}

	/**
	 * The one visible control of this kind with this text.
	 * @param {Locator} root
	 * @param {string} text
	 * @param {FindOptions} [options]
	 * @returns {Promise<Locator>}
	 */
	async find(root, text, options = {}) {
		return Finder.findOne(this.candidates(root, text), {
			what: `${this.name} "${text}"`,
			explain: () => Finder.visibleNames(root, this.roles, text),
			...options
		});
	}

	/**
	 * All visible elements of this kind, right now (no waiting).
	 * @param {Locator} root
	 * @returns {Locator}
	 */
	findAll(root) {
		if (this.isRow) {
			return Table.rows(root);
		}
		if (this.isText) {
			return root.getByText(/\S/).locator("visible=true");
		}
		return this.roles.map((role) => root.getByRole(role)).reduce((a, b) => a.or(b)).locator("visible=true");
	}

	/**
	 * How many visible elements of this kind there are. Rows count what the table reports (its
	 * counter "Products (123)", growing trigger, aria-rowcount), so tables that render only part of
	 * their rows count right.
	 * @param {Locator} root
	 * @returns {Promise<number>}
	 */
	async count(root) {
		return this.isRow ? Table.count(root) : this.findAll(root).count();
	}

	/**
	 * The n-th (1-based) visible element of this kind: the 2. row, the 1. button.
	 * @param {Locator} root
	 * @param {number} position  1-based
	 * @param {{ timeout?: number }} [options]
	 * @returns {Promise<Locator>}
	 */
	async findNth(root, position, { timeout = DEFAULT_TIMEOUT } = {}) {
		// Rows: a filter's tokens ("=trackingId-27431470") are rows too, but only when nothing else is
		const groups = this.normalized === "row" ? [Table.rows(root).and(root.locator(":not(.sapMToken)")), Table.rows(root)]
			: this.isText ? [root.getByText(/\S/)]
				: this.roles.map((role) => root.getByRole(role));
		const deadline = Date.now() + timeout;
		do {
			for (const group of groups) {
				// the one element looked at in the page, as findOne does: the click needs not ask again
				const { visible, matches: [match] } = await lookAt(group, position - 1);
				if (match) {
					return Object.assign(visible.nth(position - 1), { [MATCH]: match });
				}
			}
			await sleep(50);
		} while (Date.now() < deadline);
		const counts = await Promise.all(groups.map((g) => g.locator("visible=true").count()));
		const count = Math.max(...counts);
		throw new Error(`no ${position}. ${this.name} found (waited ${timeout} ms): there ${count === 1 ? "is 1" : `are ${count}`} visible here`);
	}
}

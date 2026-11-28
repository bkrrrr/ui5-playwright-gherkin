// A kind of control as a step names it: "button", "row", "tab", "text" ...
// Each word stands for ARIA roles; text words ("text", "label") mean any visible text.

import { DEFAULT_TIMEOUT, Finder, sleep } from "./Finder.js";
import { Table } from "../table/Table.js";

/** Words used in steps and the ARIA roles they stand for. Unknown words are tried as role names. */
const ROLES = {
	button: ["button", "menuitem"],
	link: ["link"],
	tab: ["tab"],
	checkbox: ["checkbox"],
	radio: ["radio"],
	radiobutton: ["radio"],
	switch: ["switch", "checkbox"],
	input: ["textbox", "combobox", "searchbox", "spinbutton"],
	field: ["textbox", "combobox", "searchbox", "spinbutton"],
	textbox: ["textbox"],
	textarea: ["textbox"],
	select: ["combobox", "button"],
	combobox: ["combobox"],
	searchfield: ["searchbox", "textbox"],
	slider: ["slider"],
	item: ["listitem", "option", "row", "treeitem", "menuitem", "tab", "gridcell"],
	listitem: ["listitem", "option", "row", "treeitem"],
	menulistitem: ["menuitem", "listitem"],
	menuitem: ["menuitem"],
	option: ["option"],
	row: ["row", "listitem", "option", "treeitem"],
	cell: ["gridcell", "cell"],
	node: ["treeitem"],
	heading: ["heading"],
	title: ["heading"],
	dialog: ["dialog", "alertdialog"],
	popover: ["dialog"],
	image: ["img"],
	icon: ["img", "presentation"],
	step: ["listitem", "option", "button"],
	tile: ["link", "button", "article", "listitem", "group"],
	avatar: ["img", "button"],
	toolbar: ["toolbar"],
	list: ["list", "listbox", "tree"],
	table: ["grid", "table", "treegrid"]
};

/** Words that mean "any visible text", not a particular control. */
const TEXT_WORDS = new Set(["text", "label", "message", "value", "status"]);

export class ControlKind {
	/** @param {string} word  as written in the step, e.g. "button" or "rows" */
	static of(word) {
		return new ControlKind(word);
	}

	/**
	 * More words, or more roles for a known word, through `extend`.
	 * @param {Record<string, string[]>} words  word -> ARIA roles
	 */
	static add(words = {}) {
		for (const [word, roles] of Object.entries(words)) {
			ROLES[word] = [...new Set([...(ROLES[word] ?? []), ...roles])];
		}
	}

	/** All words and the roles they stand for, for the step catalog. */
	static words() {
		return { ...ROLES, ...Object.fromEntries([...TEXT_WORDS].map((w) => [w, ["any visible text"]])) };
	}

	constructor(word) {
		this.word = word;
		this.key = word.toLowerCase().replace(/[^a-z]/g, "");
		this.isText = TEXT_WORDS.has(this.key);
		this.roles = this.isText ? [] : ROLES[this.key] || [this.key];
	}

	/** Words for popups: without a location they are looked for on the whole page. */
	get isPopup() {
		return /^(dialog|popover|alertdialog)s?$/.test(this.key);
	}

	/** Rows and items are counted as table/list rows. */
	get isRow() {
		return /^(row|item|listitem)$/.test(this.key);
	}

	/** Locators this kind with this text may mean, best first. */
	candidates(root, text) {
		const byText = [root.getByText(text, { exact: true }), ...Finder.partial([root.getByText(text)])];
		if (this.isText) {
			return this.key === "label" ? [root.getByLabel(text, { exact: true }), ...byText] : byText;
		}
		const exact = this.roles.map((role) => root.getByRole(role, { name: text, exact: true }));
		const partOfName = this.roles.map((role) => root.getByRole(role, { name: text }));
		// UI5 sometimes does not expose the visible text as accessible name (a tooltip wins):
		// fall back to the element of that role that contains the text
		const containing = this.roles.map((role) => root.getByRole(role).filter({ hasText: text }));
		return [...exact, ...Finder.partial([...partOfName, ...containing]), ...(this.key === "button" ? [] : byText)];
	}

	/** The one visible control of this kind with this text. */
	async find(root, text, options = {}) {
		return Finder.first(this.candidates(root, text), {
			what: `${this.word} "${text}"`,
			explain: () => Finder.visibleNames(root, this.roles, text),
			...options
		});
	}

	/** All visible elements of this kind. */
	all(root) {
		if (this.isRow) {
			return Table.rows(root);
		}
		if (this.isText) {
			return root.getByText(/\S/).locator("visible=true");
		}
		return this.roles.map((role) => root.getByRole(role)).reduce((a, b) => a.or(b)).locator("visible=true");
	}

	/** The n-th (1-based) visible element of this kind: the 2. row, the 1. button. */
	async nth(root, n, { timeout = DEFAULT_TIMEOUT } = {}) {
		// Rows: a filter's tokens ("=trackingId-27431470") are rows too, but only when nothing else is
		const groups = this.key === "row" ? [Table.rows(root).and(root.locator(":not(.sapMToken)")), Table.rows(root)]
			: this.isText ? [root.getByText(/\S/)]
				: this.roles.map((role) => root.getByRole(role));
		const deadline = Date.now() + timeout;
		do {
			for (const group of groups) {
				const visible = group.locator("visible=true");
				if (await visible.count() >= n) {
					return visible.nth(n - 1);
				}
			}
			await sleep(100);
		} while (Date.now() < deadline);
		const counts = await Promise.all(groups.map((g) => g.locator("visible=true").count()));
		const count = Math.max(...counts);
		throw new Error(`no ${n}. ${this.word} found (waited ${timeout} ms): there ${count === 1 ? "is 1" : `are ${count}`} visible here`);
	}
}

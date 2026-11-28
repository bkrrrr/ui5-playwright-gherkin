// Turns an element into the words of a step: `the button "Save" at the "dialog"`.
//
// Candidates are built from what a user sees (src/record/facts.js), shortest first, and each one
// is checked with the steps' own resolver: a sentence is used only when it finds exactly this
// element, strictly (no other element matches as well). So every recorded step replays.

import { Areas } from "../find/Areas.js";
import { ControlKind } from "../find/ControlKind.js";
import { Finder } from "../find/Finder.js";
import { AtArea, InRowWith, PageScope } from "../grammar/Location.js";
import { Table } from "../table/Table.js";
import { NamedTarget, PositionTarget, TextTarget } from "../grammar/Target.js";
import { facts } from "./facts.js";

const MARK = "data-ui5g-record";

/** The word a step uses for an ARIA role, the most natural first. */
const WORDS = {
	button: ["button"], menuitem: ["button", "menuitem"], link: ["link"], tab: ["tab"], checkbox: ["checkbox"],
	radio: ["radio"], switch: ["switch"], textbox: ["input"], searchbox: ["searchfield", "input"],
	combobox: ["select", "combobox", "input"], spinbutton: ["input"], slider: ["slider"], option: ["option"],
	row: ["row"], listitem: ["item", "row"], treeitem: ["node", "row"], gridcell: ["cell"], heading: ["title"],
	img: ["image"], dialog: ["dialog"],
	// messages (a toast is role "alert") read as text: `the text "Saved" at the "message toast"`
	alert: ["text"], status: ["text"]
};
const ROLES = Object.keys(WORDS);
const REGION_ROLES = ["dialog", "alertdialog", "region", "group", "toolbar", "form", "navigation", "tablist"];
/**
 * Areas by the selectors the steps use (without Playwright's :visible), narrowest first. Read when
 * recording, so areas added through `extend` count.
 */
const areas = () => {
	const dom = (selector) => selector.replaceAll(":visible", "");
	const popups = Object.fromEntries(Object.entries(Areas.POPUP_AREAS)
		.filter(([name]) => name === "dialog" || name === "popover").map(([name, s]) => [name, dom(s)]));
	const order = ["table toolbar", "filter bar", "page footer", "page title", "page header", "tab bar", "toolbar", "form",
		"navigation"];
	return { ...popups, ...Object.fromEntries(order.map((name) => [name, dom(Areas.PAGE_AREAS[name])])) };
};

/** A step string: "..." with \ and " escaped, as Cucumber's {string} reads it. */
export const quote = (text) => `"${String(text).replace(/\\/g, "\\\\").replace(/"/g, "\\\"")}"`;

/** How a target is written in a step. */
export function targetText(target) {
	if (target instanceof NamedTarget) return `the ${target.kind.word} ${quote(target.text)}`;
	if (target instanceof PositionTarget) return `the ${target.n}. ${target.kind.word}`;
	return quote(target.text);
}

/** How a location is written in a step (with its leading space, or ""). */
export function locationText(location) {
	if (location instanceof AtArea) return ` at the ${quote(location.name)}`;
	if (location instanceof InRowWith) return ` in the row ${quote(location.text)}`;
	return "";
}

/**
 * Describes an element as a target and location of the steps.
 *
 * @param {import("../page/Ui5Page.js").Ui5Page} ui5
 * @param {{ evaluate: Function }} element  a Playwright Locator or ElementHandle (or the sandbox's)
 * @param {object} [options]
 * @param {boolean} [options.input]  name an input the way `I write ... into` does: by its label
 * @returns {Promise<{ text: string, target: object, location: object, byPosition: boolean, facts: object }>}
 *   text: `the button "Save" at the "dialog"`; byPosition: no name was unique, a position is used
 */
export async function describe(ui5, element, { input = false } = {}) {
	const page = ui5.page;
	// in a popup that is still opening: name it once it has opened, so the name says where it is
	// (`at the "dialog"`), which makes the replayed step wait for that too
	await ui5.waiting.untilPopupsOpened();
	await page.locator(`[${MARK}]`).evaluateAll((els, mark) => els.forEach((el) => el.removeAttribute(mark)), MARK);
	const seen = await element.evaluate(facts, { roles: ROLES, areas: areas(), regionRoles: REGION_ROLES, mark: MARK });
	try {
		const words = [...(seen.isTile ? ["tile"] : []), ...(WORDS[seen.role] ?? [seen.role || "text"])];
		const asInput = input && seen.isInput;
		// a few candidates of each kind, shortest first: the short name a user reads ("Manage Travels"),
		// not a long accessible name; a name that matches more than this element is skipped anyway
		const shortest = [...seen.names.slice(0, 5)].sort((a, b) => a.length - b.length);
		const named = shortest.flatMap((name) => [
			...(asInput ? [] : words.map((word) => new NamedTarget(ControlKind.of(word), name))),
			new TextTarget(name)
		]);
		// In a dialog or popover: say so. A replayed step then waits for it to open, instead of
		// looking at the page while it is still opening.
		const popup = seen.areas.find((name) => name === "dialog" || name === "popover");
		const locations = [
			...(popup ? [new AtArea(popup)] : []),
			new PageScope(),
			...seen.areas.filter((name) => name !== popup).map((name) => new AtArea(name)),
			...seen.regions.slice(0, 2).map((title) => new AtArea(title)),
			...seen.rowCells.slice(0, 3).map((text) => new InRowWith(text))
		];
		for (const location of locations) {
			for (const target of named) {
				if (await finds(ui5, target, location, asInput) === true) return result(target, location, false, seen);
			}
		}
		// No name is unique anywhere: the position, in the narrowest place first. Positions have no
		// gaps: after the last one there is nothing more to try (and trying costs time the user waits).
		const word = asInput ? "input" : words[0];
		for (const location of [...locations].reverse().slice(0, 2)) {
			for (let n = 1; n <= 30; n++) {
				const target = new PositionTarget(n, ControlKind.of(word));
				const found = await finds(ui5, target, location, asInput);
				if (found === true) return result(target, location, true, seen);
				if (found === null) break;
			}
		}
		throw new Error(`no step finds this ${seen.role || "element"}${seen.names[0] ? ` "${seen.names[0]}"` : ""}`);
	} finally {
		await page.locator(`[${MARK}]`).evaluateAll((els, mark) => els.forEach((el) => el.removeAttribute(mark)), MARK);
	}
}

function result(target, location, byPosition, seen) {
	return { text: `${targetText(target)}${locationText(location)}`, target, location, byPosition, facts: seen };
}

/**
 * Where a location looks, as Reference.root() resolves it, but without waiting: the recorder
 * looks at a page that is already there, and tries many locations.
 */
async function root(ui5, location) {
	const now = { timeout: 1 };
	if (location instanceof AtArea) {
		return Areas.find(ui5.page, ui5.page.locator("body"), location.name, now);
	}
	if (location instanceof InRowWith) {
		return Finder.first([Table.rows(await ui5.scope()).filter({ hasText: location.text })], { ...now, what: "row" });
	}
	return ui5.scope();
}

/**
 * Does this target in this location find the marked element, and only it?
 * @returns {Promise<boolean|null>} true: exactly it; false: another element; null: nothing (not
 *   found, ambiguous, or the location is not there)
 */
async function finds(ui5, target, location, input) {
	let found;
	try {
		const strict = !(target instanceof PositionTarget);
		found = await target.resolve(await root(ui5, location), { strict, input, timeout: 1 });
	} catch {
		return null;
	}
	// the element's own document: a driver may run this function outside the app's window
	return found.evaluate((el, mark) => {
		const marked = el.ownerDocument.querySelector(`[${mark}]`);
		return !!marked && (el === marked || marked.contains(el));
	}, MARK).catch(() => false);
}

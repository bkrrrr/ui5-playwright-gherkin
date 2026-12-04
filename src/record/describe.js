// Turns an element into the words of a step: `the button "Save" at the "dialog"`.
//
// Candidates are built from what a user sees (src/record/facts.js), shortest first, and each one
// is checked with the steps' own resolver: a sentence is used only when it finds exactly this
// element, strictly (no other element matches as well). So every recorded step replays.

import { Areas } from "../find/Areas.js";
import { Finder } from "../find/Finder.js";
import { Kind } from "../find/Kind.js";
import { Table } from "../table/Table.js";
import { PAGE_AREAS, POPUP_AREAS } from "../vocabulary/area.js";
import { ROLE_KINDS } from "../vocabulary/kind.js";
import { AtArea, InRowContaining, InScope } from "../vocabulary/location.js";
import { AnyWithText, KindAtPosition, KindWithText, quote } from "../vocabulary/target.js";
import { facts } from "./facts.js";

export { quote };

const MARK = "data-ui5g-record";

const ROLES = Object.keys(ROLE_KINDS);
/** Regions a recorded step may name by title; fewer than the steps know, the likely ones. */
const REGION_ROLES = ["dialog", "alertdialog", "region", "group", "toolbar", "form", "navigation", "tablist"];
/**
 * Areas by the selectors the steps use (without Playwright's :visible), narrowest first. Read when
 * recording, so areas added through `extend` count.
 */
const areas = () => {
	const dom = (selector) => selector.replaceAll(":visible", "");
	const popups = Object.fromEntries(Object.entries(POPUP_AREAS)
		.filter(([name]) => name !== "message toast" && name !== "message popover")
		.map(([name, s]) => [name, dom(s)]));
	const order = ["table toolbar", "filter bar", "page footer", "page title", "page header", "tab bar", "toolbar", "form",
		"navigation"];
	const extra = Object.keys(PAGE_AREAS).filter((name) => !order.includes(name) && name !== "table" && name !== "list");
	return { ...popups, ...Object.fromEntries([...order, ...extra].map((name) => [name, dom(PAGE_AREAS[name])])) };
};

/** How a target is written in a step: its toString(). */
export function targetText(target) {
	return String(target);
}

/** How a location is written in a step (with its leading space, or ""): its toString(). */
export function locationText(location) {
	return String(location);
}

/** @typedef {{ role: string, names: string[] }} DescribedFacts */

/**
 * Describes an element as a target and location of the steps.
 *
 * @param {import("../page/Ui5Page.js").Ui5Page} ui5
 * @param {{ evaluate: Function }} element  a Playwright Locator or ElementHandle (or one with its API)
 * @param {object} [options]
 * @param {boolean} [options.input]  name an input the way `I write ... into` does: by its label
 * @returns {Promise<{ text: string, target: object, location: object, byPosition: boolean, facts: DescribedFacts }>}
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
		const kinds = [...(seen.isTile ? ["tile"] : []), ...(ROLE_KINDS[seen.role] ?? [seen.role || "text"])];
		const asInput = input && seen.isInput;
		// a few candidates of each kind, shortest first: the short name a user reads ("Manage Travels"),
		// not a long accessible name; a name that matches more than this element is skipped anyway
		const shortest = [...seen.names.slice(0, 5)].sort((a, b) => a.length - b.length);
		const named = shortest.flatMap((name) => [
			...(asInput ? [] : kinds.map((kind) => new KindWithText(Kind.of(kind), name))),
			new AnyWithText(name)
		]);
		// In a dialog or popover: say so. A replayed step then waits for it to open, instead of
		// looking at the page while it is still opening.
		const popup = seen.areas.find((name) => Boolean(POPUP_AREAS[name]));
		const locations = [
			...(popup ? [new AtArea(popup)] : []),
			new InScope(),
			...seen.areas.filter((name) => name !== popup).map((name) => new AtArea(name)),
			...seen.regions.slice(0, 2).map((title) => new AtArea(title)),
			...seen.rowCells.slice(0, 3).map((text) => new InRowContaining(text))
		];
		for (const location of locations) {
			for (const target of named) {
				if (await finds(ui5, target, location, asInput) === true) return result(target, location, false, seen);
			}
		}
		// No name is unique anywhere: the position, in the narrowest place first. Positions have no
		// gaps: after the last one there is nothing more to try (and trying costs time the user waits).
		const kind = asInput ? "input" : kinds[0];
		for (const location of [...locations].reverse().slice(0, 2)) {
			for (let n = 1; n <= 30; n++) {
				const target = new KindAtPosition(n, Kind.of(kind));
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
 * Where a location looks, as TargetReference.root() finds it, but without waiting: the recorder
 * looks at a page that is already there, and tries many locations.
 */
async function root(ui5, location) {
	const now = { timeout: 1 };
	if (location instanceof AtArea) {
		return Areas.find(ui5.page, ui5.page.locator("body"), location.name, now);
	}
	if (location instanceof InRowContaining) {
		return Finder.findOne([Table.rows(await ui5.scope()).filter({ hasText: location.text })], { ...now, what: "row" });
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
		const options = { strict: !(target instanceof KindAtPosition), timeout: 1 };
		const within = await root(ui5, location);
		found = await (input ? target.findField(within, options) : target.find(within, options));
	} catch {
		return null;
	}
	// the element's own document: a driver may run this function outside the app's window
	return found.evaluate((el, mark) => {
		const marked = el.ownerDocument.querySelector(`[${mark}]`);
		return !!marked && (el === marked || marked.contains(el));
	}, MARK).catch(() => false);
}

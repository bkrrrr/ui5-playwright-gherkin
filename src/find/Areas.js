// <area>: named parts of a page that steps can be scoped to (`at the "page footer"`), and how to
// find one. The names and their selectors are data in src/vocabulary/area.js.

import { DEFAULT_TIMEOUT, Finder } from "./Finder.js";
import { AREA_ALIASES, PAGE_AREAS, POPUP_AREAS, REGION_ROLES, SPECIAL_AREAS } from "../vocabulary/area.js";

/** @typedef {import("@playwright/test").Locator} Locator */
/** @typedef {import("@playwright/test").Page} Page */

export class Areas {
	/**
	 * More selectors for areas, through `extend`: a new name, or more controls for a known one.
	 * @param {Record<string, string>} [areas]  name -> CSS selector, inside the page
	 * @param {Record<string, string>} [popups]  name -> CSS selector, anywhere in the document
	 */
	static add(areas = {}, popups = {}) {
		const merge = (into, name, selector) => {
			const key = name.trim().toLowerCase();
			const known = into[key]?.split(", ") ?? [];
			into[key] = [...new Set([...known, ...selector.split(", ")])].join(", ");
		};
		Object.entries(areas).forEach(([name, selector]) => merge(PAGE_AREAS, name, selector));
		Object.entries(popups).forEach(([name, selector]) => merge(POPUP_AREAS, name, selector));
	}

	/**
	 * All area names steps know (steps.json "areas").
	 * @returns {string[]}
	 */
	static names() {
		return [...SPECIAL_AREAS, ...Object.keys(PAGE_AREAS), ...Object.keys(POPUP_AREAS),
			...Object.keys(AREA_ALIASES)];
	}

	/**
	 * The visible area with this name inside `within`. Known names ("page footer", "dialog",
	 * "table toolbar" ...) map to UI5 page parts and match all their visible elements (a page
	 * has a header and a sub-header); any other name is the title of a region, toolbar, dialog ...
	 * @param {Page} page  for popups, which are anywhere in the document
	 * @param {Locator} within  where to look for page areas
	 * @param {string} name
	 * @param {{ timeout?: number }} [options]
	 * @returns {Promise<Locator>}
	 */
	static async find(page, within, name, { timeout = DEFAULT_TIMEOUT } = {}) {
		const known = Areas.#known(page, within, name.trim().toLowerCase());
		if (known) {
			return Finder.findAll([known], { timeout, what: `area "${name}"` });
		}
		const byTitle = [
			...REGION_ROLES.map((role) => within.getByRole(role, { name, exact: true })),
			...REGION_ROLES.map((role) => within.getByRole(role, { name }))
		];
		return Finder.findOne(byTitle, { timeout, what: `area "${name}"` });
	}

	static #known(page, within, key) {
		key = AREA_ALIASES[key] || key;
		if (key === "page") {
			return within;
		}
		if (key === "view") {
			return within.locator(".sapUiView").first();
		}
		if (POPUP_AREAS[key]) {
			return page.locator(POPUP_AREAS[key]).last();
		}
		return PAGE_AREAS[key] ? within.locator(PAGE_AREAS[key]) : null;
	}
}

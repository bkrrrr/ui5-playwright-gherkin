// A user input found the way a user names it: by its label, accessible name, placeholder or tooltip.

import { Finder } from "./Finder.js";

const INPUT_ROLES = ["textbox", "combobox", "searchbox", "spinbutton", "slider"];

export class Field {
	/** @returns {Promise<import("@playwright/test").Locator>} */
	static async find(root, label, options = {}) {
		return Finder.first([
			root.getByLabel(label, { exact: true }),
			...INPUT_ROLES.map((role) => root.getByRole(role, { name: label, exact: true })),
			root.getByPlaceholder(label, { exact: true }),
			root.getByLabel(label),
			...INPUT_ROLES.map((role) => root.getByRole(role, { name: label })),
			root.getByPlaceholder(label),
			root.getByTitle(label, { exact: true })
		], { what: `input "${label}"`, explain: () => Finder.visibleNames(root, INPUT_ROLES, label), ...options });
	}
}

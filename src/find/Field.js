// A user input found the way a user names it: by its label, accessible name, placeholder or tooltip.
// For reading values also a display field: the text next to a label (forms in display mode often
// do not link the two, a user reads them as a pair).

import { Finder } from "./Finder.js";

const INPUT_ROLES = ["textbox", "combobox", "searchbox", "spinbutton", "slider"];
const EDITABLE = "input, textarea, [contenteditable=true], " + INPUT_ROLES.map((r) => `[role=${r}]`).join(", ");

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export class Field {
	/**
	 * editable: only elements a user can type into (writing waits for the input to appear rather
	 * than taking, say, a launchpad tile whose label contains the text); reading takes display
	 * fields too.
	 * @returns {Promise<import("@playwright/test").Locator>}
	 */
	static async find(root, label, { editable = false, ...options } = {}) {
		const exact = [
			root.getByLabel(label, { exact: true }),
			...INPUT_ROLES.map((role) => root.getByRole(role, { name: label, exact: true })),
			root.getByPlaceholder(label, { exact: true })
		];
		const partial = [
			root.getByLabel(label),
			...INPUT_ROLES.map((role) => root.getByRole(role, { name: label })),
			root.getByPlaceholder(label),
			root.getByTitle(label, { exact: true })
		];
		const typeable = root.locator(EDITABLE);
		// Reading: a field, not a button or link with that name (the launchpad's app title "Travel")
		const field = root.locator(":not(button, a, [role=button], [role=link])");
		const only = (locators, kind) => locators.map((c) => c.and(kind));
		const candidates = editable
			? [...only(exact, typeable), ...Finder.partial(only(partial, typeable))]
			: [...only(exact, field), Field.#displayed(root, label), ...Finder.partial(only(partial, field))];
		return Finder.first(candidates, { what: `input "${label}"`, explain: () => Finder.visibleNames(root, INPUT_ROLES, label), ...options });
	}

	/**
	 * The first element with text after a label that reads exactly `label` (a colon may follow). A
	 * label is a label element, a UI5 Label, or a term of a description list (forms in display mode
	 * render "Booking Fee:" / "90.00 EUR" as term and definition).
	 */
	static #displayed(root, label) {
		const inLabel = "ancestor-or-self::label or ancestor-or-self::dt or ancestor-or-self::*[@role='term'] or " +
			"ancestor-or-self::*[contains(concat(' ', @class, ' '), ' sapMLabel ')]";
		return root.locator("label, .sapMLabel, dt, [role=term]")
			.filter({ hasText: new RegExp(`^\\s*${escapeRegExp(label)}\\s*:?\\s*$`), visible: true })
			.locator(`xpath=following::*[normalize-space(.) != ''][not(${inLabel})][1]`);
	}
}

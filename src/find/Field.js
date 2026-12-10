// A user input found the way a user names it: by its label, accessible name, placeholder or tooltip.
// For reading values also a display field: the text next to a label (forms in display mode often
// do not link the two, a user reads them as a pair).

import { Finder } from "./Finder.js";
import { INPUT_ROLES, TYPEABLE_SELECTOR } from "../vocabulary/kind.js";

/** @typedef {import("@playwright/test").Locator} Locator */
/** @typedef {import("./Finder.js").FindOptions} FindOptions */

/** Elements that are not fields though they may carry its name: the launchpad's app title "Travel". */
const NOT_A_FIELD = ":not(button, a, [role=button], [role=link])";
/** Where a display field's label is: a label element, a UI5 Label, a term of a description list. */
const LABELS = "label, .sapMLabel, dt, [role=term]";
const IN_LABEL = "ancestor-or-self::label or ancestor-or-self::dt or ancestor-or-self::*[@role='term'] or " +
	"ancestor-or-self::*[contains(concat(' ', @class, ' '), ' sapMLabel ')]";

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export class Field {
	/**
	 * The one input (or display field) a user means by this label.
	 *
	 * Tried in this order, the first that shows wins:
	 * 1. named exactly: label, accessible name of an input role, placeholder
	 * 2. (reading only) a display field: the text after a label that reads exactly `label`
	 * 3. named in part, or by tooltip (taken only when 1. and 2. stay empty for a second)
	 *
	 * @param {Locator} root  where to look
	 * @param {string} label  as the user reads it: "Customer"
	 * @param {FindOptions & { editable?: boolean }} [options]
	 *   editable: only elements a user can type into (writing waits for the input to appear rather
	 *   than taking, say, a launchpad tile whose label contains the text); else display fields count too
	 * @returns {Promise<Locator>}
	 * @example await Field.find(page.locator("body"), "Customer", { editable: true, strict: true })
	 */
	static async find(root, label, { editable = false, ...options } = {}) {
		const fits = root.locator(editable ? TYPEABLE_SELECTOR : NOT_A_FIELD);
		const fitting = (locators) => locators.map((locator) => locator.and(fits));
		const candidates = [
			...fitting(Field.#namedExactly(root, label)),
			...(editable ? [] : [Field.#nextToLabel(root, label)]),
			...Finder.asPartialMatch(fitting(Field.#namedInPart(root, label)))
		];
		return Finder.findOne(candidates, {
			what: `input "${label}"`,
			explain: () => Finder.visibleNames(root, INPUT_ROLES, label),
			...options
		});
	}

	/** Label, accessible name of an input role, or placeholder: exactly this text. */
	static #namedExactly(root, label) {
		return [
			root.getByLabel(label, { exact: true }),
			// the input roles in one query: Playwright works out accessible names once per query
			INPUT_ROLES.map((role) => root.getByRole(role, { name: label, exact: true })).reduce((a, b) => a.or(b)),
			root.getByPlaceholder(label, { exact: true })
		];
	}

	/** Label, accessible name or placeholder containing the text, or a tooltip of exactly it. */
	static #namedInPart(root, label) {
		return [
			root.getByLabel(label),
			INPUT_ROLES.map((role) => root.getByRole(role, { name: label })).reduce((a, b) => a.or(b)),
			root.getByPlaceholder(label),
			root.getByTitle(label, { exact: true })
		];
	}

	/**
	 * The first element with text after a label that reads exactly `label` (a colon may follow).
	 * Forms in display mode render "Booking Fee:" / "90.00 EUR" as label and text, or as term and
	 * definition of a description list.
	 */
	static #nextToLabel(root, label) {
		return root.locator(LABELS)
			.filter({ hasText: new RegExp(`^\\s*${escapeRegExp(label)}\\s*:?\\s*$`), visible: true })
			.locator(`xpath=following::*[normalize-space(.) != ''][not(${IN_LABEL})][1]`);
	}
}

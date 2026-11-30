// A <target> in a <location>, as written in a step: `the button "Save" at the "page footer"`.
// Steps made with defineSentence get one for "<target>"; `ui5.locate(text)` makes one from text.

import { InScope } from "../vocabulary/location.js";

/** @typedef {import("@playwright/test").Locator} Locator */
/** @typedef {import("../find/Finder.js").FindOptions} FindOptions */
/** @typedef {import("../vocabulary/target.js").FieldOptions} FieldOptions */
/**
 * Any target of src/vocabulary/target.js.
 * @typedef {import("../vocabulary/target.js").KindWithText | import("../vocabulary/target.js").KindAtPosition |
 *   import("../vocabulary/target.js").AnyWithText} Target
 */
/**
 * Any location of src/vocabulary/location.js.
 * @typedef {import("../vocabulary/location.js").InScope | import("../vocabulary/location.js").AtArea |
 *   import("../vocabulary/location.js").InRowAt | import("../vocabulary/location.js").InRowContaining} Location
 */

export class TargetReference {
	/**
	 * @param {import("../page/Ui5Page.js").Ui5Page} ui5
	 * @param {Target|null} target  null for steps that take only a location (`I should see 3 rows<location>`)
	 * @param {Location} [location]  default: InScope (no location)
	 */
	constructor(ui5, target, location = new InScope()) {
		this.ui5 = ui5;
		this.target = target;
		this.location = location;
	}

	/** As written in a step: `the button "Save" at the "page footer"`. */
	toString() {
		return `${this.target ?? ""}${this.location}`.trim();
	}

	/**
	 * Where the target is looked for. Popups (`a dialog`) without a location: the whole page.
	 * @returns {Promise<Locator>}
	 */
	async root() {
		if (this.location instanceof InScope && this.target && "kind" in this.target && this.target.kind.isPopup) {
			return this.ui5.page.locator("body");
		}
		return this.location.root(this.ui5);
	}

	/**
	 * The one element meant. Waits until it shows.
	 * @param {FindOptions} [options]  strict: fail when several match equally well (actions use it, so
	 *   they never act on a guess)
	 * @returns {Promise<Locator>}
	 * @example await ui5.press(await target.find({ strict: true }))
	 */
	async find(options = {}) {
		return this.#target().find(await this.root(), options);
	}

	/**
	 * The input meant, found by its label, accessible name, placeholder (or position: `the 2. input`).
	 * @param {FieldOptions} [options]  editable: only inputs a user can type into; else display
	 *   fields (a text next to its label) count too
	 * @returns {Promise<Locator>}
	 * @example await ui5.write(await target.findField({ editable: true, strict: true }), "Jane")
	 */
	async findField(options = {}) {
		return this.#target().findField(await this.root(), options);
	}

	/**
	 * Is it visible right now? A location that is gone counts as not visible. Does not wait.
	 * @returns {Promise<boolean>}
	 */
	async isVisible() {
		const root = await this.root().catch(() => null);
		return root ? this.#target().isVisibleIn(root) : false;
	}

	#target() {
		if (!this.target) {
			throw new Error(`no target to find: "${this}" names only a location`);
		}
		return this.target;
	}
}

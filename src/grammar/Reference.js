// A target in a location, as written in a step: `the button "Save" at the "page footer"`.

export class Reference {
	/**
	 * @param {import("../page/Ui5Page.js").Ui5Page} ui5
	 * @param {object|null} target    a Target, or null for steps that only take a location
	 * @param {object} location       a Location
	 */
	constructor(ui5, target, location) {
		this.ui5 = ui5;
		this.target = target;
		this.location = location;
	}

	toString() {
		return `${this.target ?? ""}${this.location}`.trim();
	}

	/** Where the target is looked for. Popups (`a dialog`) without a location: the whole page. */
	async root() {
		if (this.location.constructor.expression === "" && this.target?.kind?.isPopup) {
			return this.ui5.page.locator("body");
		}
		return this.location.root(this.ui5);
	}

	/**
	 * The one element meant.
	 * strict: fail when several match equally well (actions use it, so they never act on a guess).
	 * input: look for a user input by its label.
	 */
	async resolve(options = {}) {
		return this.target.resolve(await this.root(), options);
	}

	/** Is it visible right now? A location that is gone counts as not visible. */
	async isVisible() {
		const root = await this.root().catch(() => null);
		return root ? this.target.isVisibleIn(root) : false;
	}
}

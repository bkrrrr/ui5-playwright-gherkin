import { test as bddTest, createBdd } from "playwright-bdd";
import { area, waitForUi5 } from "./dom.js";

/**
 * State a scenario carries between steps, like `this` in cucumber-js:
 * - which part of the page steps look at (`I look at the "dialog"`),
 * - the control the last step acted on (`Then it is "disabled"`),
 * - uncaught page errors (for `Then no errors occurred`).
 */
export class Ui5World {
	constructor(page, { sites, deviceSizes }) {
		this.page = page;
		this.sites = sites;
		this.deviceSizes = deviceSizes;
		this.focusArea = null;
		this.last = null;
		this.errors = [];
		page.on("pageerror", (error) => this.errors.push(error));
	}

	/** Where steps look when they name no area: the open dialog/popover, else the focused area, else the page. */
	async scope() {
		const popup = this.page.locator(".sapMDialog:visible, .sapMPopover:visible, .sapMMsgPopover:visible").last();
		if (await popup.count()) {
			return popup;
		}
		return this.focusArea ? area(this.page, this.page.locator("body"), this.focusArea) : this.page.locator("body");
	}

	/** An area of the page, inside the focused area when there is one. */
	async area(name) {
		const root = this.focusArea && !/^(page|dialog|popover|message)/i.test(name)
			? await area(this.page, this.page.locator("body"), this.focusArea)
			: this.page.locator("body");
		return area(this.page, root, name);
	}

	/**
	 * URL of a site named in a step: its entry in ui5Sites, else the "*" entry, else the
	 * name itself (a URL or path). {name} is replaced by the name, {0}, {1} ... by the
	 * step's parameters.
	 */
	siteUrl(name, parameters) {
		const pattern = this.sites[name] ?? this.sites["*"] ?? name;
		return parameters.reduce(
			(url, value, i) => url.replaceAll(`{${i}}`, encodeURIComponent(value)),
			pattern.replaceAll("{name}", encodeURIComponent(name)));
	}

	async open(name, parameters = []) {
		this.focusArea = null;
		this.last = null;
		await this.page.goto(this.siteUrl(name, parameters));
		await waitForUi5(this.page);
	}
}

export const test = bddTest.extend({
	/**
	 * Sites steps can open by name: `Given I open the site "Orders"`.
	 * A map { name: url }; "*" is used for names not in the map. URLs may contain
	 * {name}, and {0}, {1} ... for `with the parameters: "a", "b"`.
	 */
	ui5Sites: [{}, { option: true }],
	/** Window sizes for `Given I use a "phone"`. */
	ui5DeviceSizes: [{
		phone: { width: 390, height: 844 },
		tablet: { width: 1024, height: 768 },
		desktop: { width: 1440, height: 900 }
	}, { option: true }],
	ui5: async ({ page, ui5Sites, ui5DeviceSizes }, use) => {
		await use(new Ui5World(page, { sites: ui5Sites, deviceSizes: ui5DeviceSizes }));
	}
});

export const { Given, When, Then, Before, After } = createBdd(test);

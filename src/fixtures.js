import { test as bddTest, createBdd } from "playwright-bdd";
import { area, waitForUi5 } from "./dom.js";

/**
 * State a scenario carries between steps, like `this` in cucumber-js:
 * - which part of the page steps look at (`I look at the "dialog"`),
 * - the control the last step acted on (`Then it is "disabled"`),
 * - uncaught page errors (for `Then no errors occurred`).
 */
export class Ui5World {
	constructor(page, { sites, deviceSizes, language }) {
		this.page = page;
		this.sites = sites;
		this.language = language;
		this.deviceSizes = deviceSizes;
		this.focusArea = null;
		this.last = null;
		this.errors = [];
		page.on("pageerror", (error) => this.errors.push(error));
	}

	/**
	 * Where steps look when they name no area: the open dialog or popover (not an input's
	 * picker list), else the area looked at, else the page.
	 */
	async scope() {
		// a picker (the list of a Select, ComboBox, suggestions) belongs to its input: it does not count
		const popup = this.page.locator(".sapMDialog:visible, .sapMPopover:visible:not(.sapMSltPicker), .sapMMsgPopover:visible").last();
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
		await this.page.goto(withLanguage(this.siteUrl(name, parameters), this.language));
		await waitForUi5(this.page);
	}
}

/** Adds sap-language to a URL (before its #hash), so the app's texts, which steps match, are known. */
function withLanguage(url, language) {
	if (!language || /[?&]sap-language=/.test(url)) {
		return url;
	}
	const [path, hash = ""] = url.split(/(?=#)/);
	return `${path}${path.includes("?") ? "&" : "?"}sap-language=${encodeURIComponent(language)}${hash}`;
}

const options = bddTest.extend({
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
	/**
	 * Language of the app under test, e.g. "EN" or "DE". Steps match visible texts, so
	 * tests depend on it: set it, and also `use: { locale }` for the browser.
	 */
	ui5Language: [undefined, { option: true }],
	ui5: async ({ page, ui5Sites, ui5DeviceSizes, ui5Language }, use) => {
		await use(new Ui5World(page, { sites: ui5Sites, deviceSizes: ui5DeviceSizes, language: ui5Language }));
	}
});

/** Context options a worker-wide context takes from the project's `use`. */
const CONTEXT_OPTIONS = ["baseURL", "viewport", "locale", "timezoneId", "userAgent", "deviceScaleFactor", "isMobile",
	"hasTouch", "colorScheme", "ignoreHTTPSErrors", "extraHTTPHeaders", "httpCredentials", "permissions", "geolocation"];

/**
 * With reuseContext (UI5_REUSE_CONTEXT=1, set by defineUi5BddConfig({ reuseContext: true })) all
 * tests of a worker share one browser context: each test still gets its own page and a full
 * page load, but the browser cache keeps UI5's files, which makes opening sites much faster.
 * Cookies, localStorage and sessionStorage are cleared after each test.
 */
export const test = process.env.UI5_REUSE_CONTEXT === "1"
	? options.extend({
		ui5SharedContext: [async ({ browser }, use, workerInfo) => {
			const use_ = workerInfo.project.use || {};
			const context = await browser.newContext(Object.fromEntries(CONTEXT_OPTIONS.filter((k) => use_[k] !== undefined).map((k) => [k, use_[k]])));
			await use(context);
			await context.close();
		}, { scope: "worker" }],
		context: async ({ ui5SharedContext }, use) => {
			await use(ui5SharedContext);
			await ui5SharedContext.clearCookies();
		},
		page: async ({ context }, use) => {
			const page = await context.newPage();
			await use(page);
			// storage is per origin: clear it from the page, a DOM API
			await page.evaluate(() => {
				try {
					localStorage.clear();
					sessionStorage.clear();
				} catch { /* about:blank or an opaque origin */ }
			}).catch(() => {});
			await page.close();
		}
	})
	: options;

const bdd = createBdd(test);

/** Every step this package and its users define, for the step catalog (steps.json). */
export const registry = [];
const recording = (keyword) => (expression, fn) => {
	registry.push({ keyword, expression, fn });
	return bdd[keyword](expression, fn);
};

export const Given = recording("Given");
export const When = recording("When");
export const Then = recording("Then");
export const { Before, After } = bdd;

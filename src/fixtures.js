// The Playwright test with this package's options and the `ui5` fixture (a Ui5Page).

import { test as bddTest } from "playwright-bdd";
import { Ui5Page } from "./page/Ui5Page.js";
import { withSharedContext } from "./sharedContext.js";

const withUi5 = bddTest.extend({
	/**
	 * Sites `Given I open the site "<name>"` can open: { name: url }; "*" for any other name.
	 * URLs may contain {name}, and {0}, {1} ... for `with the parameters: "a", "b"`.
	 */
	ui5Sites: [{}, { option: true }],
	/** Window sizes for `Given I use a "phone"` and `Then I should see the columns`. */
	ui5DeviceSizes: [{
		phone: { width: 390, height: 844 },
		tablet: { width: 1024, height: 768 },
		desktop: { width: 1440, height: 900 }
	}, { option: true }],
	/** Language of the app, e.g. "EN": steps match visible texts. Set `use: { locale }` too. */
	ui5Language: [undefined, { option: true }],
	/** Roles and their test users for `Given I am logged in as "<role>"`: { employee: { username, password } } */
	ui5Users: [{}, { option: true }],
	/** Values remembered in a scenario; shared by the scenarios of a @journey (reuseContext). */
	// eslint-disable-next-line no-empty-pattern -- Playwright reads fixture names from the pattern
	ui5Remembered: async ({}, use, testInfo) => {
		if (testInfo.tags.includes("@journey")) {
			throw new Error("@journey needs reuseContext: true in defineUi5BddConfig (the scenarios share one page)");
		}
		await use(new Map());
	},
	ui5: async ({ page, ui5Sites, ui5DeviceSizes, ui5Language, ui5Remembered, ui5Users, baseURL }, use) => {
		await use(new Ui5Page(page, {
			sites: ui5Sites, deviceSizes: ui5DeviceSizes, language: ui5Language, remembered: ui5Remembered,
			users: ui5Users, baseURL
		}));
	}
});

/** reuseContext is set by defineUi5BddConfig and read here, in every worker. */
export const test = process.env.UI5_REUSE_CONTEXT === "1" ? withSharedContext(withUi5) : withUi5;

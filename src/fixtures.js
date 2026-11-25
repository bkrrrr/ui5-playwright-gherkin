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
	ui5: async ({ page, ui5Sites, ui5DeviceSizes, ui5Language }, use) => {
		await use(new Ui5Page(page, { sites: ui5Sites, deviceSizes: ui5DeviceSizes, language: ui5Language }));
	}
});

/** reuseContext is set by defineUi5BddConfig and read here, in every worker. */
export const test = process.env.UI5_REUSE_CONTEXT === "1" ? withSharedContext(withUi5) : withUi5;

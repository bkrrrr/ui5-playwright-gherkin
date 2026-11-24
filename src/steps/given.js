import { Given } from "../fixtures.js";
import { parseList, waitForUi5 } from "../dom.js";

/**
 * @example Given I open the site "Orders"
 * @example Given I open the site "/index.html#/orders"
 */
Given("I open the site {string}", async ({ ui5 }, site) => {
	await ui5.open(site);
});

/**
 * Parameters fill {0}, {1} ... of the configured site URL.
 * @example Given I open the site "Order" with the parameters: "4711", "items"
 */
Given("I open the site {string} with the parameters: {}", async ({ ui5 }, site, parameters) => {
	await ui5.open(site, parseList(parameters));
});

/**
 * @example Given I use a "phone"
 */
Given("I use a {string}", async ({ page, ui5 }, device) => {
	const size = ui5.deviceSizes[device];
	if (!size) {
		throw new Error(`unknown device "${device}", known: ${Object.keys(ui5.deviceSizes).join(", ")}`);
	}
	await page.setViewportSize(size);
	if (page.url().startsWith("http")) {
		await page.reload();
		await waitForUi5(page);
	}
});

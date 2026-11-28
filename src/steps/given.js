// Steps that set the scene: which site, which device.

import { parseList } from "../page/Sites.js";

/** Registers the Given steps with a Given from playwright-bdd, sandbox-playwright-gherkin or any Cucumber. */
export function givenSteps({ Given }) {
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
	 * Goes to a site from where the scenario is, without starting over: in a @journey, where the
	 * scenario before ended. Stays when the site is already shown.
	 * @example Given I navigate to the site "Manage Travels"
	 */
	Given("I navigate to the site {string}", async ({ ui5 }, site) => {
		await ui5.navigate(site);
	});

	/** @example Given I use a "phone" */
	Given("I use a {string}", async ({ ui5 }, device) => {
		await ui5.useDevice(device);
	});
}

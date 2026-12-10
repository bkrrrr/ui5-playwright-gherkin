// Clicking like a user: a user clicks what they see. UI5 puts invisible stand-ins where its controls
// are (a Select's hidden combobox, a FileUploader's transparent file input) and lets parts of one
// control cover each other (a Select's text over its combobox, an icon over a button). For those,
// click the control's root element at once: waiting for the stand-in to become clickable only runs
// into the timeout (5 s per step).

import { MATCH, describeMatches } from "./Finder.js";

/** @param {import("@playwright/test").Locator} locator */
export async function userClick(locator) {
	const control = locator.locator("xpath=ancestor-or-self::*[@data-sap-ui][1]");
	// a locator from the Finder knows already; any other is asked
	let standsIn = locator[MATCH] ? locator[MATCH].standsIn : await ask(locator);
	if (standsIn === null) {
		// outside the window: what covers it shows only once it is scrolled into view
		await locator.scrollIntoViewIfNeeded({ timeout: 5_000 }).catch(() => {});
		standsIn = await ask(locator);
	}
	if (standsIn) {
		await control.click({ timeout: 5_000 });
		return;
	}
	try {
		await locator.click({ timeout: 5_000 });
	} catch (error) {
		if (!/intercepts pointer events/.test(error.message)) {
			throw error;
		}
		await control.click({ timeout: 5_000 });
	}
}

/** Does it stand in for its control? One round trip, no waiting; null: outside the window. */
async function ask(locator) {
	const [first] = await locator.evaluateAll(describeMatches).catch(() => []);
	return first ? first.standsIn : false;
}

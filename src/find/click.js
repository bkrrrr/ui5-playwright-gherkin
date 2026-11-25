// Clicking like a user: parts of one UI5 control can cover each other (an icon or a label
// over a Select's button). When the click lands on another part of the control, click the
// control's root element, which is what the user sees and clicks.

/** @param {import("@playwright/test").Locator} locator */
export async function userClick(locator) {
	try {
		await locator.click({ timeout: 5_000 });
	} catch (error) {
		if (!/intercepts pointer events/.test(error.message)) {
			throw error;
		}
		await locator.locator("xpath=ancestor-or-self::*[@data-sap-ui][1]").click({ timeout: 5_000 });
	}
}

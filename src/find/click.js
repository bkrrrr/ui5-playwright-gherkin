// Clicking like a user: a user clicks what they see. UI5 puts invisible stand-ins where its controls
// are (a Select's hidden combobox, a FileUploader's transparent file input) and lets parts of one
// control cover each other (a Select's text over its combobox, an icon over a button). For those,
// click the control's root element at once: waiting for the stand-in to become clickable only runs
// into the timeout (5 s per step).

/** @param {import("@playwright/test").Locator} locator */
export async function userClick(locator) {
	const control = locator.locator("xpath=ancestor-or-self::*[@data-sap-ui][1]");
	if (await standsIn(locator)) {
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

/**
 * Does the element only stand in for its UI5 control? Invisible (UI5's pseudo-invisible text, fully
 * transparent) or covered by another part of the same control. Does not wait.
 */
async function standsIn(locator) {
	return locator.evaluate((el) => {
		// a part of a control (a control's root is clicked as it is)
		const control = el.hasAttribute("data-sap-ui") ? null : el.closest("[data-sap-ui]");
		if (!control) {
			return false;
		}
		if (el.matches(".sapUiPseudoInvisibleText, .sapUiInvisibleText") || el.ownerDocument.defaultView.getComputedStyle(el).opacity === "0") {
			return true;
		}
		const box = el.getBoundingClientRect();
		if (!box.width || !box.height) {
			return false;
		}
		const hit = el.ownerDocument.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
		return !!hit && hit !== el && !el.contains(hit) && control.contains(hit);
	}, null, { timeout: 5_000 }).catch(() => false);
}

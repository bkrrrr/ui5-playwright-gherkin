// Clicking like a user: a user clicks what they see. UI5 puts invisible stand-ins where its controls
// are (a Select's hidden combobox, a FileUploader's transparent file input) and lets parts of one
// control cover each other (a Select's text over its combobox, an icon over a button). For those,
// click the control's root element at once: waiting for the stand-in to become clickable only runs
// into the timeout (5 s per step).
//
// Fast: a locator from the Finder comes with what the page showed when it was found. When that was a
// moment ago, on a page not being drawn any more, and a click at the element's centre reaches it (on top
// there, enabled, in the window), the mouse clicks there at once. Playwright's click checks the same in
// several round trips (scrolled into view, stable, enabled, hit) before it sends the same mouse events:
// 100-300 ms per click on a busy machine.

import { MATCH, describeMatches } from "./Finder.js";

/** How old a look at the page may be for its point to be clicked: older, the page may have moved. */
const FRESH = 200;
/**
 * How long the page's DOM must have been unchanged at that look: a page still being drawn moves things
 * (an Object Page's header and anchor bar), and Playwright's click checks right before it clicks.
 */
const STILL = 100;

/** @param {import("@playwright/test").Locator} locator */
export async function userClick(locator) {
	const mouse = locator.page?.()?.mouse; // not in every driver (the sandbox's clicks run in the page)
	// a locator from the Finder knows what the page showed (an old look keeps all but where to click);
	// any other is looked at now
	let match = locator[MATCH];
	if (match && Date.now() - match.seen >= FRESH) {
		match = { ...match, point: undefined };
	}
	match ??= await look(locator);
	if (match.outside) {
		// outside the window: what covers it, and where a click lands, shows once it is scrolled into view
		await locator.evaluateAll(scrollIntoView).catch(() => {});
		match = await look(locator);
	}
	if (match.point && match.unchanged >= STILL && typeof mouse?.click === "function") {
		await mouse.click(match.point.x, match.point.y);
		return;
	}
	const control = locator.locator("xpath=ancestor-or-self::*[@data-sap-ui][1]");
	if (match.standsIn) {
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
 * Scrolls the first element into view and waits until it stands still there. The page notices the scrolling only
 * in its next frame and may move then (sap.f.DynamicPage collapses its header, all below moves up): between a
 * button pressed and released the click would be lost. Playwright's click checks before it scrolls, not after.
 * Self-contained: it runs in the page.
 */
async function scrollIntoView([el]) {
	if (!el) return;
	const top = () => el.getBoundingClientRect().top;
	const frame = () => new Promise((resolve) => {
		window.requestAnimationFrame(resolve);
		setTimeout(resolve, 100); // no frames while hidden
	});
	el.scrollIntoView({ block: "center", inline: "center" });
	const end = Date.now() + 2_000;
	await frame();
	for (let still = 0, last = top(); still < 2 && Date.now() < end;) {
		await frame();
		still = top() === last ? still + 1 : 0;
		last = top();
	}
}

/** What describeMatches() sees of it now: one round trip, no waiting. standsIn null: outside the window. */
async function look(locator) {
	const [first] = await locator.evaluateAll(describeMatches).catch(() => []);
	return first ? { ...first, seen: Date.now() } : { standsIn: false };
}

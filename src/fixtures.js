// The Playwright test with this package's options and the `ui5` fixture (a Ui5Page).

import { devices } from "@playwright/test";
import { test as bddTest } from "playwright-bdd";
import { Ui5Page } from "./page/Ui5Page.js";
import { withSharedContext } from "./sharedContext.js";

/**
 * The options and fixtures of the `ui5` test, as the Ui5Page reads them.
 * @type {import("@playwright/test").Fixtures<{
 *   ui5Sites: Record<string, string>, ui5DeviceSizes: Record<string, { width: number, height: number }>,
 *   ui5Language: string | undefined, ui5AnimationMode: string | undefined, ui5StepTimeLimit: number | undefined,
 *   ui5MockTenant: boolean, ui5Remembered: Map<string, string>,
 *   ui5Users: Record<string, { username: string, password: string }>, ui5: Ui5Page },
 *   {}, import("@playwright/test").PlaywrightTestArgs & import("@playwright/test").PlaywrightTestOptions &
 *   import("playwright-bdd").BddTestFixtures,
 *   import("@playwright/test").PlaywrightWorkerArgs & import("@playwright/test").PlaywrightWorkerOptions &
 *   import("playwright-bdd").BddWorkerFixtures>}
 */
const ui5Fixtures = {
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
	/**
	 * UI5's animation mode for every site, as sap-ui-animation-mode: "none" is recommended for tests
	 * (dialogs, popovers and toasts appear and go at once, no step waits for a fade).
	 */
	ui5AnimationMode: [undefined, { option: true }],
	/**
	 * ms a step may take; a slower step fails. Page loads (a site opened, a reload) are not counted.
	 * Off by default; this package's own tests use it, so a step that waits for nothing shows up.
	 */
	ui5StepTimeLimit: [undefined, { option: true }],
	/** Roles and their test users for `Given I am logged in as "<role>"`: { employee: { username, password } } */
	ui5Users: [{}, { option: true }],
	/**
	 * Against a mock server (SAP's UI5 tooling mock server): every test opens its sites with a
	 * sap-client of its own, so it gets its own copy of the mock data and no test sees what another
	 * changed. The scenarios of a @journey share one (they go on from each other); a retry gets a new one.
	 */
	ui5MockTenant: [false, { option: true }],
	/** Values remembered in a scenario; shared by the scenarios of a @journey (reuseContext). */
	// eslint-disable-next-line no-empty-pattern -- Playwright reads fixture names from the pattern
	ui5Remembered: async ({}, use, testInfo) => {
		if (testInfo.tags.includes("@journey")) {
			throw new Error("@journey needs reuseContext: true in defineUi5BddConfig (the scenarios share one page)");
		}
		await use(new Map());
	},
	ui5: async ({
		page, ui5Sites, ui5DeviceSizes, ui5Language, ui5AnimationMode, ui5Remembered, ui5Users, ui5MockTenant,
		baseURL, httpCredentials
	}, use, testInfo) => {
		await use(new Ui5Page(page, {
			sites: ui5Sites, deviceSizes: ui5DeviceSizes, language: ui5Language, animationMode: ui5AnimationMode,
			remembered: ui5Remembered, users: ui5Users, baseURL, signIn: httpCredentials,
			urlParameters: ui5MockTenant ? { "sap-client": mockTenant(testInfo) } : {}
		}));
	}
};

/**
 * The mock server tenant of a test: its own, or its journey's (the feature file), new on a retry.
 * @param {import("@playwright/test").TestInfo} testInfo
 */
export function mockTenant(testInfo) {
	const of = testInfo.tags.includes("@journey") ? testInfo.file : testInfo.testId;
	let hash = 2166136261; // FNV-1a
	for (const ch of `${of}`) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619) >>> 0;
	return `t${hash.toString(36)}${testInfo.retry ? `r${testInfo.retry}` : ""}`;
}

/**
 * What the app sees in every test: the test driver's standard desktop size and environment, whatever the project's
 * device. The app lays itself out for what it sees (its width, touch, the user agent UI5 reads, the viewport meta
 * tag, which a phone profile applies), so tests need the same here on every device; a step (`I use a "phone"`)
 * changes the size. Visually small on a phone is fine: the app's size does not change.
 */
export const STANDARD_WINDOW = { width: 1440, height: 900 };
const STANDARD_ENVIRONMENT = {
	viewport: STANDARD_WINDOW,
	isMobile: false,
	hasTouch: false,
	deviceScaleFactor: 1,
	userAgent: devices["Desktop Chrome"].userAgent
};

// given as fixtures, not with use(): use() is only allowed while Playwright loads a test file, and this module is
// also imported outside a test run (Abnamo's core reads the step registry)
// Playwright reads a fixture's first parameter, so it must be an object pattern, also an empty one
// eslint-disable-next-line no-empty-pattern
const fixed = (value) => async ({}, use) => use(value);
const withUi5 = bddTest.extend({
	...ui5Fixtures,
	...Object.fromEntries(Object.entries(STANDARD_ENVIRONMENT).map(([name, value]) => [name, fixed(value)]))
});

/** reuseContext is set by defineUi5BddConfig and read here, in every worker. */
export const test = process.env.UI5_REUSE_CONTEXT === "1" ? withSharedContext(withUi5) : withUi5;

export { nestedStep } from "#step";

// reuseContext: all tests of a worker share one browser context. Each test still gets its own
// page and a full page load, but the browser keeps UI5's files in its cache, which pays off
// when UI5 comes over the network (end-to-end tests against a real system). Cookies,
// localStorage and sessionStorage are cleared after each test.
//
// Journeys: the scenarios of a feature tagged @journey are steps of one process. They run in
// order (tag the feature @mode:serial too) in the same page, with the same cookies, storage and
// remembered values, so each scenario goes on where the one before ended.

/** Context options a worker-wide context takes from the project's `use`. */
const CONTEXT_OPTIONS = ["baseURL", "viewport", "locale", "timezoneId", "userAgent", "deviceScaleFactor", "isMobile",
	"hasTouch", "colorScheme", "ignoreHTTPSErrors", "extraHTTPHeaders", "httpCredentials", "permissions", "geolocation"];

/** @param {import("@playwright/test").TestType} test */
export function withSharedContext(test) {
	return test.extend({
		ui5SharedContext: [async ({ browser }, use, workerInfo) => {
			const projectOptions = workerInfo.project.use || {};
			const options = Object.fromEntries(CONTEXT_OPTIONS
				.filter((name) => projectOptions[name] !== undefined)
				.map((name) => [name, projectOptions[name]]));
			const context = await browser.newContext(options);
			await use(context);
			await context.close();
		}, { scope: "worker" }],

		/** The journey running in this worker: its feature file, page and remembered values. */
		// eslint-disable-next-line no-empty-pattern -- Playwright reads fixture names from the pattern
		ui5Journey: [async ({}, use) => {
			const journey = { file: null, page: null, remembered: new Map() };
			await use(journey);
			await journey.page?.close().catch(() => {});
		}, { scope: "worker" }],

		context: async ({ ui5SharedContext }, use, testInfo) => {
			await use(ui5SharedContext);
			if (!isJourney(testInfo)) {
				await ui5SharedContext.clearCookies();
			}
		},

		page: async ({ context, ui5Journey }, use, testInfo) => {
			if (!isJourney(testInfo)) {
				await endJourney(ui5Journey, context);
				const page = await context.newPage();
				await use(page);
				await clearStorage(page);
				await page.close();
				return;
			}
			if (ui5Journey.file !== testInfo.file || !ui5Journey.page || ui5Journey.page.isClosed()) {
				await endJourney(ui5Journey, context);
				const page = await context.newPage();
				Object.assign(ui5Journey, { file: testInfo.file, page, remembered: new Map() });
			}
			await use(ui5Journey.page); // stays open for the journey's next scenario
		},

		ui5Remembered: async ({ ui5Journey }, use, testInfo) => {
			await use(isJourney(testInfo) ? ui5Journey.remembered : new Map());
		}
	});
}

const isJourney = (testInfo) => testInfo.tags.includes("@journey");

/** Closes the page of an earlier journey and clears what it left. */
async function endJourney(journey, context) {
	if (journey.page) {
		await clearStorage(journey.page);
		await journey.page.close().catch(() => {});
		await context.clearCookies();
		Object.assign(journey, { file: null, page: null, remembered: new Map() });
	}
}

/** localStorage and sessionStorage are per origin: cleared from the page, a DOM API. */
async function clearStorage(page) {
	await page.evaluate(() => {
		try {
			localStorage.clear();
			sessionStorage.clear();
		} catch { /* about:blank or an opaque origin */ }
	}).catch(() => {});
}

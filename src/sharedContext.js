// reuseContext: all tests of a worker share one browser context. Each test still gets its own
// page and a full page load, but the browser keeps UI5's files in its cache, which pays off
// when UI5 comes over the network (end-to-end tests against a real system). Cookies,
// localStorage and sessionStorage are cleared after each test.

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

		context: async ({ ui5SharedContext }, use) => {
			await use(ui5SharedContext);
			await ui5SharedContext.clearCookies();
		},

		page: async ({ context }, use) => {
			const page = await context.newPage();
			await use(page);
			await clearStorage(page);
			await page.close();
		}
	});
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

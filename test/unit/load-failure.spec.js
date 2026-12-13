// With UI5_DEBUG=load, a page load that times out says what it still waited for. Off by default.
import { expect, test } from "@playwright/test";
import { Ui5Page } from "../../src/page/Ui5Page.js";

const SITE = "http://load.test";

/** A site whose page waits for a script that never comes. */
async function hangingSite(page) {
	await page.route(`${SITE}/index.html`, (route) => route.fulfill({
		contentType: "text/html", body: "<html><head><script src=\"hangs.js\"></script></head><body>app</body></html>"
	}));
	await page.route(`${SITE}/hangs.js`, () => {}); // never answered
	page.setDefaultNavigationTimeout(1500);
}

test.afterEach(() => {
	delete process.env.UI5_DEBUG;
});

test("with UI5_DEBUG=load, a load that times out names the script it still waited for", async ({ page }) => {
	process.env.UI5_DEBUG = "load";
	await hangingSite(page);

	const error = await new Ui5Page(page).open(`${SITE}/index.html`).catch((e) => e);
	expect(error.message).toContain("Timeout");
	expect(error.message).toMatch(/Still loading: http:\/\/load\.test\/hangs\.js \(\d+ s\)/);
	expect(error.message).not.toContain("index.html (");
});

test("by default, a load that times out fails as Playwright says", async ({ page }) => {
	await hangingSite(page);

	const error = await new Ui5Page(page).open(`${SITE}/index.html`).catch((e) => e);
	expect(error.message).toContain("Timeout");
	expect(error.message).not.toContain("Still loading");
});

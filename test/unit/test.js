// Playwright's test, counting which of this package's code runs in the page (npm run coverage)
import { test as base } from "@playwright/test";
import { saveCounts, startCounting } from "../../src/counting.js";

export const test = base.extend({
	page: async ({ page }, use) => {
		await startCounting(page);
		await use(page);
		await saveCounts(page);
	}
});
export { expect } from "@playwright/test";

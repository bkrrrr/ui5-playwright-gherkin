import { defineConfig, devices } from "@playwright/test";
import { cucumberReporter } from "playwright-bdd";
import { defineUi5BddConfig } from "./src/index.js";

const PORT = Number(process.env.PORT || 8765);
const CI = !!process.env.CI;

const testDir = defineUi5BddConfig({
	features: process.env.FEATURES || "test/features/**/*.feature",
	steps: "test/steps/*.js"
});

export default defineConfig({
	testDir,
	fullyParallel: true,
	forbidOnly: CI,
	retries: CI ? 1 : 0,
	workers: CI ? 2 : undefined,
	timeout: 60_000,
	expect: { timeout: 10_000 },
	reporter: CI
		? [["github"], ["html", { open: "never" }], ["junit", { outputFile: "test-results/junit.xml" }], cucumberReporter("json", { outputFile: "test-results/cucumber.json" })]
		: [["list"], ["html", { open: "never" }]],
	use: {
		baseURL: `http://localhost:${PORT}/`,
		// Every sap.m demo kit sample is a site: Given I open the site "Button"
		ui5Sites: { "Sample": "sample.html?id={0}", "*": "sample.html?id={name}" },
		trace: "retain-on-failure",
		screenshot: "only-on-failure",
		...devices["Desktop Chrome"]
	},
	webServer: {
		command: "node test/host/server.js",
		url: `http://localhost:${PORT}/sample.html`,
		reuseExistingServer: !CI,
		env: { PORT: String(PORT) }
	}
});

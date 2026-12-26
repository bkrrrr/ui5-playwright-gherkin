import { defineConfig, devices } from "@playwright/test";
import { cucumberReporter } from "playwright-bdd";
import { defineUi5BddConfig } from "./src/index.js";

const PORT = Number(process.env.PORT || 8765);
const CI = !!process.env.CI;

const testDir = defineUi5BddConfig({
	features: process.env.FEATURES || "test/features/**/*.feature",
	steps: "test/steps/*.js",
	macros: "test/macros/macros.feature",
	// one browser context per worker: UI5's files stay in the browser cache between tests
	reuseContext: process.env.UI5_REUSE_CONTEXT !== "0"
});

export default defineConfig({
	fullyParallel: true,
	forbidOnly: CI,
	retries: CI ? 1 : 0,
	workers: CI ? 2 : undefined,
	timeout: 60_000,
	expect: { timeout: 10_000 },
	reporter: CI
		? [["github"], ["html", { open: "never" }], ["junit", { outputFile: "test-results/junit.xml" }], cucumberReporter("json", { outputFile: "test-results/cucumber.json" })]
		: [["./src/reporters/short-failures.js"], ["html", { open: "never" }]],
	use: {
		baseURL: `http://localhost:${PORT}/`,

		//viewport: {
		//	width: 1920,
		//	height: 1080,
		//},
		//screen: {
		//	width: 1920,
		//	height: 1080,
		//},
		// Every sap.m demo kit sample is a site: Given I open the site "Button"
		// steps match visible texts: fix the language of UI5 and of the browser
		ui5Language: "EN",
		locale: "en-US",
		// as recommended (README): no fading dialogs and toasts to wait for
		ui5AnimationMode: "none",
		// strict: a step that takes longer fails (page loads not counted), so a wait for nothing shows up.
		// Steps take 40-300 ms (docs/step-times.md); a busy CI machine doubles that. A timeout run into (5 s), a
		// fade or a partial match waited for (1-2 s) is over it. Apps slow on purpose: @ui5StepTimeLimit:<ms>.
		ui5StepTimeLimit: 1000,
		ui5Sites: {
			"Sample": "sample.html?id={0}", "Products": "fixtures/products.html", "Products with a sub-page": "fixtures/products-nav.html",
			"Prices": "fixtures/prices.html", "Who am I": "fixtures/whoami.html",
			"Who am I, behind a sign-in page": "system/whoami.html", "Drawn late": "fixtures/drawn-late.html", "*": "sample.html?id={name}"
		},
		ui5Users: { tester: { username: "tester", password: "secret" } },
		trace: "retain-on-failure",
		screenshot: "only-on-failure",
		...devices["Desktop Chrome"]
	},
	projects: [
		// the Gherkin features (generated into testDir by bddgen)
		{ name: "features", testDir },
		// the @animated scenarios with UI5's animations on: steps must not wait for a fade either
		{ name: "animated", testDir, grep: /@animated/, use: { ui5AnimationMode: "full" } },
		// tests of the helpers that Gherkin cannot express (failures, messages)
		{ name: "unit", testDir: "test/unit" }
	],
	webServer: {
		command: "node test/host/server.js",
		url: `http://localhost:${PORT}/sample.html`,
		reuseExistingServer: !CI,
		env: { PORT: String(PORT) }
	}
});

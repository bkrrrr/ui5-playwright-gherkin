import js from "@eslint/js";
import globals from "globals";

export default [
	{ ignores: ["node_modules/", ".features-gen/", ".ui5-cache/", "tm-core-ui/", "playwright-report/", "test-results/"] },
	js.configs.recommended,
	{
		files: ["**/*.js"],
		languageOptions: { ecmaVersion: 2024, sourceType: "module", globals: globals.node }
	},
	{
		// runs in the browser, inside UI5 (the sample host page, not the tests)
		files: ["test/host/boot.js"],
		languageOptions: { sourceType: "script", globals: { ...globals.browser, sap: "readonly" } }
	},
	{
		// functions passed to locator.evaluate() run in the page
		files: ["src/**/*.js"],
		languageOptions: { globals: { ...globals.node, document: "readonly" } }
	}
];

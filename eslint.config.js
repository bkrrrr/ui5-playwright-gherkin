import js from "@eslint/js";
import globals from "globals";

export default [
	{ ignores: ["node_modules/", ".features-gen/", ".ui5-cache/", "playwright-report/", "test-results/"] },
	js.configs.recommended,
	{
		files: ["**/*.js"],
		languageOptions: { ecmaVersion: 2024, sourceType: "module", globals: globals.node },
		rules: {
			// readable code: lines up to 120 characters; long texts and patterns may stay on one line
			"max-len": ["error", { code: 120, tabWidth: 4, ignoreStrings: true, ignoreTemplateLiterals: true,
				ignoreRegExpLiterals: true, ignoreUrls: true, ignoreComments: false }]
		}
	},
	{
		// runs in the browser, inside UI5 (the sample host page, not the tests)
		files: ["test/host/boot.js"],
		languageOptions: { sourceType: "script", globals: { ...globals.browser, sap: "readonly" } }
	},
	{
		// functions passed to locator.evaluate() run in the page
		files: ["src/**/*.js"],
		languageOptions: { globals: { ...globals.node, document: "readonly", window: "readonly" } }
	}
];

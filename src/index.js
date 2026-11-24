import { fileURLToPath } from "node:url";
import { defineBddConfig } from "playwright-bdd";

export { test, Given, When, Then, Before, After, Ui5World } from "./fixtures.js";
export * as dom from "./dom.js";

/** Glob of this package's step definitions, for playwright-bdd's `steps` option. */
export const ui5Steps = fileURLToPath(new URL("./steps/", import.meta.url)).replaceAll("\\", "/") + "*.js";
const fixtures = fileURLToPath(new URL("./fixtures.js", import.meta.url)).replaceAll("\\", "/");

/**
 * defineBddConfig with this package's UI5 steps added.
 * reuseContext: tests of a worker share one browser context (own page each, storage cleared),
 * so the browser keeps UI5's files cached between tests.
 * @example
 *   const testDir = defineUi5BddConfig({ features: "features/*.feature", steps: "steps/*.js" });
 */
export function defineUi5BddConfig({ steps = [], reuseContext = false, ...config } = {}) {
	if (reuseContext) {
		process.env.UI5_REUSE_CONTEXT = "1"; // read by the fixtures in every worker
	}
	return defineBddConfig({
		...config,
		steps: [fixtures, ui5Steps, ...[steps].flat()]
	});
}

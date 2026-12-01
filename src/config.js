// defineUi5BddConfig: playwright-bdd's defineBddConfig with this package's steps added.

import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineBddConfig } from "playwright-bdd";

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url)).replaceAll("\\", "/");

/** This package's step definitions for playwright-bdd's `steps` option. */
export const ui5Steps = path("./steps/playwright.js");

/**
 * @param {object} config  playwright-bdd options (features, steps ...), plus:
 * @param {string | string[]} [config.steps]  step files besides this package's (playwright-bdd's `steps`)
 * @param {string} [config.macros]  a macros.feature: sentences made of core steps (see src/macros.js)
 * @param {boolean} [config.reuseContext]  tests of a worker share one browser context (own page each,
 *   storage cleared), so the browser keeps UI5's files cached between tests
 * @example
 *   const testDir = defineUi5BddConfig({ features: "features/*.feature", steps: "steps/*.js" });
 */
export function defineUi5BddConfig({ steps = [], reuseContext = false, macros, ...config } = {}) {
	if (reuseContext) {
		process.env.UI5_REUSE_CONTEXT = "1"; // read by the fixtures in every worker
	} else if (process.env.UI5_REUSE_CONTEXT === "1") {
		delete process.env.UI5_REUSE_CONTEXT;
	}
	if (macros) {
		process.env.UI5_MACROS = resolve(macros); // read by steps/macros.js in every worker
	} else {
		delete process.env.UI5_MACROS;
	}
	// the step files besides this package's, for tools that read the config (Abnamo loads extensions from it)
	process.env.UI5_STEPS = JSON.stringify([steps].flat().map((s) => resolve(s)));
	return defineBddConfig({
		...config,
		steps: [path("./fixtures.js"), path("./registry.js"), ui5Steps, ...(macros ? [path("./steps/macros.js")] : []), ...[steps].flat()]
	});
}

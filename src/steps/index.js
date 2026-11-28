// This package's steps, for any Cucumber that gives Given, When and Then: playwright-bdd
// (./playwright.js), sandbox-playwright-gherkin, or a list (stepList).

import { givenSteps } from "./given.js";
import { thenSteps } from "./then.js";
import { whenSteps } from "./when.js";

/** Registers every step of this package. */
export function defineSteps({ Given, When, Then }) {
	givenSteps({ Given: recalling(Given) });
	whenSteps({ When: recalling(When) });
	thenSteps({ Then: recalling(Then) });
}

/**
 * Registers steps whose texts get $name replaced by remembered values first, so every step takes
 * them: `When I write "$travel" into "Search"`.
 */
function recalling(Keyword) {
	return (expression, fn) => {
		// Playwright reads fixture names from the destructuring, so they are named here
		const step = async ({ ui5, page }, ...args) =>
			fn({ ui5, page }, ...args.map((arg) => (typeof arg === "string" && ui5 ? ui5.recall(arg) : arg)));
		Object.defineProperty(step, "length", { value: fn.length });
		Keyword(expression, step);
	};
}

/**
 * The steps as data, registered nowhere: for the catalog and the generator's step runner.
 * @returns {{ keyword: "Given" | "When" | "Then", expression: string, fn: Function }[]}
 */
export function stepList() {
	const list = [];
	const record = (keyword) => (expression, fn) => list.push({ keyword, expression, fn });
	defineSteps({ Given: record("Given"), When: record("When"), Then: record("Then") });
	return list;
}

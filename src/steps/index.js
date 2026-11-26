// This package's steps, for any Cucumber that gives Given, When and Then: playwright-bdd
// (./playwright.js), gherkin-sandbox (../sandbox.js), or a list (stepList).

import { givenSteps } from "./given.js";
import { thenSteps } from "./then.js";
import { whenSteps } from "./when.js";

/** Registers every step of this package. */
export function defineSteps({ Given, When, Then }) {
	givenSteps({ Given });
	whenSteps({ When });
	thenSteps({ Then });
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

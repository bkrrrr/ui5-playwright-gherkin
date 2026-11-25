// Runs Gherkin step texts with this package's real step functions, outside a test run.
// The generator uses it to try steps before it writes them, so a generated feature only
// contains steps that already passed exactly the way the test will run them.

import { CucumberExpression, ParameterTypeRegistry } from "@cucumber/cucumber-expressions";
import { registry } from "../src/registry.js";
import { Ui5Page } from "../src/page/Ui5Page.js";
import "../src/steps/given.js";
import "../src/steps/when.js";
import "../src/steps/then.js";

const types = new ParameterTypeRegistry();
const compiled = registry.map((r) => ({ ...r, expr: new CucumberExpression(r.expression, types) }));

export function world(page) {
	return new Ui5Page(page);
}

/** Runs one step text ("I press the button \"OK\"") against a world; throws like the step would. */
export async function runStep(ui5, text) {
	const matches = compiled.map((c) => ({ c, args: c.expr.match(text) })).filter((m) => m.args);
	if (matches.length !== 1) {
		throw new Error(`${matches.length ? "ambiguous" : "no"} step definition for: ${text}`);
	}
	const { c, args } = matches[0];
	return c.fn({ ui5, page: ui5.page }, ...args.map((a) => a.getValue()));
}

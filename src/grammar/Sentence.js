// Turns one sentence into all its step definitions:
//
//   defineSentence(When, "I press <target>", async ({ ui5 }, target) => ...)
//
// registers "I press the {word} {string}", "I press the {int}. {word}", "I press {string}",
// each followed by every location ("", " at the {string}", " in the {int}. row", ...).
// "<location>" alone adds only the locations. The step function gets the fixtures, a
// TargetReference (target + location), then the sentence's own parameters ({string}, {int} ...).

import { TargetReference } from "./TargetReference.js";
import { LOCATIONS } from "../vocabulary/location.js";
import { TARGETS } from "../vocabulary/target.js";

const countParameters = (expression) => (expression.match(/\{(string|int|word|float)?\}/g) || []).length;

/**
 * @typedef {{ ui5: import("../page/Ui5Page.js").Ui5Page, page: import("@playwright/test").Page }} Fixtures
 */

/** @typedef {{ expression: string, fromArgs: (values: any[]) => any }} SentencePart */

/**
 * @param {Function} Keyword        Given, When or Then (of playwright-bdd, sandbox-playwright-gherkin or any Cucumber)
 * @param {string} sentence         with "<target>" (a target and a location) or "<location>" (a location only),
 *   plus Cucumber parameters of its own: "I write {string} into <target>"
 * @param {(fixtures: Fixtures, target: TargetReference, ...values: any[]) => Promise<void>} fn
 *   gets the fixtures, the TargetReference, then the values of the sentence's own parameters (and a data table)
 * @param {object} [options]
 * @param {SentencePart[]} [options.targets]     target classes (default: TARGETS; SEEABLE_TARGETS adds `a dialog`)
 * @param {SentencePart[]} [options.locations]   location classes (default: LOCATIONS; TABLE_LOCATIONS for whole tables)
 * @param {boolean} [options.dataTable]      the step takes a Gherkin data table
 * @example
 *   defineSentence(When, "I approve <target>", async ({ ui5 }, target) => {
 *     await ui5.press(await target.find({ strict: true }));
 *     await ui5.press(await ui5.findControl("button", "Approve", { at: "dialog" }));
 *   });
 */
export function defineSentence(Keyword, sentence, fn, options = {}) {
	const { targets = TARGETS, locations = LOCATIONS, dataTable = false } = options;
	const withTarget = sentence.includes("<target>");
	const [before, after] = sentence.split(withTarget ? "<target>" : "<location>");
	for (const Target of withTarget ? targets : [null]) {
		for (const Location of locations) {
			const expression = `${before}${Target ? Target.expression : ""}${Location.expression}${after}`;
			const sizes = [
				countParameters(before),
				Target ? countParameters(Target.expression) : 0,
				countParameters(Location.expression)
			];
			// Playwright reads fixture names from the destructuring, so they are named here
			const step = async ({ ui5, page }, ...args) => {
				const [own, targetArgs, locationArgs, rest] = split(args, sizes);
				const target = Target ? Target.fromArgs(targetArgs) : null;
				const reference = new TargetReference(ui5, target, Location.fromArgs(locationArgs));
				return fn({ ui5, page }, reference, ...own, ...rest);
			};
			// playwright-bdd checks a step function's argument count: fixtures, one per parameter, data table
			Object.defineProperty(step, "length", { value: 1 + countParameters(expression) + (dataTable ? 1 : 0) });
			Keyword(expression, step);
		}
	}
}

/** [a, b, c, d, e] with sizes [1, 2, 1] -> [[a], [b, c], [d], [e]] */
function split(args, sizes) {
	const parts = [];
	let start = 0;
	for (const size of sizes) {
		parts.push(args.slice(start, start + size));
		start += size;
	}
	return [...parts, args.slice(start)];
}


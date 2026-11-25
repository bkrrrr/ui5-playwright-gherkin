// Turns one sentence into all its step definitions:
//
//   defineSentence(When, "I press <target>", async ({ ui5 }, ref) => ...)
//
// registers "I press the {word} {string}", "I press the {int}. {word}", "I press {string}",
// each followed by every location ("", " at the {string}", " in the {int}. row", ...).
// "<location>" alone adds only the locations. The step function gets the fixtures, a
// Reference (target + location), then the sentence's own parameters ({string}, {int} ...).

import { Reference } from "./Reference.js";
import { LOCATIONS } from "./Location.js";
import { TARGETS } from "./Target.js";

const countParameters = (expression) => (expression.match(/\{(string|int|word|float)?\}/g) || []).length;

/**
 * @param {Function} Keyword        Given, When or Then
 * @param {string} sentence         with "<target>" or "<location>"
 * @param {Function} fn             async ({ ui5, page }, reference, ...values) => {}
 * @param {object} [options]
 * @param {Function[]} [options.targets]     Target classes (default: the three every verb takes)
 * @param {Function[]} [options.locations]   Location classes (default: all)
 * @param {boolean} [options.dataTable]      the step takes a Gherkin data table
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
				const reference = new Reference(ui5, target, Location.fromArgs(locationArgs));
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


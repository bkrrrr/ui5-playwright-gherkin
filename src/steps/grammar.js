// The step grammar: <verb> <target><location>.
//
// Every verb works with every target and every location, so a tester (or an AI) learns
// one pattern instead of a list of sentences:
//
//   targets                         locations
//   the button "Save"               (none)                   the open dialog/popover, else the page
//   the 2. row                      at the "page footer"     an area, or a region by its title
//   "Save"  (anything with it)      in the 2. row            a row of the table/list in view
//   a dialog (any of a kind)        in the row "HT-1000"     the row containing that text

import { anyCandidates, control, controlCandidates, field, firstVisible, nthControl, rows, visibleNames } from "../dom.js";

/** Target forms: expression and how to turn its captured values into a target. */
export const TARGETS = [
	{ expr: "the {word} {string}", parse: ([word, text]) => ({ kind: "named", word, text }), size: 2 },
	{ expr: "the {int}. {word}", parse: ([n, word]) => ({ kind: "nth", n, word }), size: 2 },
	{ expr: "{string}", parse: ([text]) => ({ kind: "text", text }), size: 1 }
];
/** "a dialog", "an option": any element of a kind; only for seeing and not seeing. */
export const ANY = { expr: "a/an {word}", parse: ([word]) => ({ kind: "nth", n: 1, word }), size: 1 };

export const LOCATIONS = [
	{ expr: "", parse: () => ({ kind: "scope" }), size: 0 },
	{ expr: " at the {string}", parse: ([name]) => ({ kind: "area", name }), size: 1 },
	{ expr: " in the {int}. row", parse: ([n]) => ({ kind: "row", n }), size: 1 },
	{ expr: " in the row {string}", parse: ([text]) => ({ kind: "rowWith", text }), size: 1 }
];

/**
 * Registers one step per target and location.
 * `before` and `after` are the words around them; the step function gets
 * (fixtures, { target, location, describe }, ...values captured in `before`/`after`).
 */
export function define(Keyword, { before, after = "", targets = TARGETS }, fn) {
	const countIn = (text) => (text.match(/\{(string|int|word|float)\}/g) || []).length;
	const pre = countIn(before);
	for (const target of targets) {
		for (const location of LOCATIONS) {
			// Playwright reads fixture names from the destructuring, so they are named here
			const expression = `${before}${target.expr}${location.expr}${after}`;
			const step = async ({ ui5, page }, ...args) => {
				const own = args.slice(0, pre);
				const t = target.parse(args.slice(pre, pre + target.size));
				const l = location.parse(args.slice(pre + target.size, pre + target.size + location.size));
				const rest = args.slice(pre + target.size + location.size);
				return fn({ ui5, page }, { target: t, location: l, describe: describe(t, l) }, ...own, ...rest);
			};
			// playwright-bdd checks the argument count: fixtures + one per parameter
			Object.defineProperty(step, "length", { value: 1 + countIn(expression) });
			Keyword(expression, step);
		}
	}
}

function describe(t, l) {
	const what = t.kind === "named" ? `${t.word} "${t.text}"` : t.kind === "nth" ? `${t.n}. ${t.word}` : `"${t.text}"`;
	const where = { scope: "", area: ` at the "${l.name}"`, row: ` in the ${l.n}. row`, rowWith: ` in the row "${l.text}"` }[l.kind];
	return what + where;
}

/** Words for popups: without a location they are looked for on the whole page, not inside the open one. */
const POPUP_WORDS = /^(dialog|popover|alertdialog)s?$/i;

/** Where a target is looked for. */
export async function rootOf(ui5, { target, location }) {
	if (location.kind === "scope" && POPUP_WORDS.test(target.word || "")) {
		return ui5.page.locator("body");
	}
	return locate(ui5, location);
}

/** The element a location stands for. */
export async function locate(ui5, location) {
	switch (location.kind) {
		case "area": return ui5.area(location.name);
		case "row": return nthControl(await ui5.scope(), "row", location.n);
		case "rowWith": return firstVisible([rows(await ui5.scope()).filter({ hasText: location.text })], { what: `row "${location.text}"` });
		default: return ui5.scope();
	}
}

/** Locators a named or text target may mean, best first. */
export function candidates(root, target) {
	return target.kind === "named" ? controlCandidates(root, target.word, target.text) : anyCandidates(root, target.text);
}

/**
 * Resolves a target in a location to one visible element.
 * input: look for a user input by its label. strict: fail when several elements match
 * equally well (actions use it, so they never act on a guess).
 */
export async function resolve(ui5, { target, location }, { input = false, strict = false, timeout } = {}) {
	const root = await rootOf(ui5, { target, location });
	const options = { strict, ...(timeout ? { timeout } : {}) };
	if (target.kind === "nth") {
		return nthControl(root, input && /^(input|field)$/i.test(target.word) ? "input" : target.word, target.n, options);
	}
	if (input) {
		return field(root, target.text, options);
	}
	if (target.kind === "named") {
		return control(root, target.word, target.text, options);
	}
	return firstVisible(candidates(root, target), {
		what: `"${target.text}"`, explain: () => visibleNames(root, [], target.text), ...options
	});
}

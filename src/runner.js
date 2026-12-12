// This package's steps without Playwright Test: a run of feature files on sandbox-playwright-gherkin's runner,
// against any page with Playwright's API (a Playwright page in Node, or the DOM page of ./frame in a browser).
// For hosts that run scenarios themselves: the sandbox page, Abnamo (desktop, server, the launchpad tile).
// Extensions registered with ./extend (such as @abnamo/sapui5-playwright-gherkin/extension) take part.

import { createRegistry, formatSnippet, parse, runFeatures as run } from "sandbox-playwright-gherkin";
import prettyModule from "@cucumber/gherkin-utils/dist/src/pretty.js";
import { defineSteps } from "./steps/index.js";
import { defineMacroText } from "./macros-text.js";
import { Ui5Page } from "./page/Ui5Page.js";

export { formatSnippet, parse };

/** "Given I use a phone" ...: the sizes the ui5 fixture uses in Playwright. */
export const DEVICE_SIZES = {
	phone: { width: 390, height: 844 },
	tablet: { width: 1024, height: 768 },
	desktop: { width: 1440, height: 900 }
};

/**
 * UI5's animation mode for the sites a run opens: "none", as recommended for tests. Dialogs, lists and toasts
 * appear and go at once, so no step waits for a fade.
 */
export const ANIMATION_MODE = "none";

/** A feature is disabled with this tag on its Feature line: CI skips it, and so does a host's Run all. */
export const SKIP_TAG = "@skip";

/** Statuses of a step or scenario that make a run fail. */
export const BAD = ["failed", "ambiguous", "undefined", "pending"];

/**
 * The steps a run knows: this package's, and a repo's own sentences (its steps/macros.feature) when given.
 * @param {{ macros?: string | null, group?: string }} [options]  group: the registry group of the package's steps
 */
export function stepRegistry({ macros = null, group } = {}) {
	const registry = createRegistry();
	// the registry (and its group) take Given, When and Then like a Cucumber; its typings do not say so
	defineSteps(/** @type {any} */ (group ? registry.group(group) : registry));
	if (macros) defineMacroText(/** @type {any} */ (registry), macros, "steps/macros.feature");
	return registry;
}

/** A scenario's world: the page and a Ui5Page on it, as the ui5 fixture is in Playwright. */
export function world(page, options = {}) {
	return { page, ui5: new Ui5Page(page, { deviceSizes: DEVICE_SIZES, animationMode: ANIMATION_MODE, ...options }) };
}

/**
 * Runs feature files with this package's steps.
 * @param {{ uri: string, source: string }[]} features
 * @param {object} options
 * @param {() => object} options.createWorld  each scenario's world: world(page, …)
 * @param {string | null} [options.macros]  the repo's steps/macros.feature
 * @param {any} [options.registry]  instead of stepRegistry({ macros })
 * @param {string} [options.tags]  a tag expression: only the scenarios that match
 * @param {AbortSignal} [options.signal]
 * @param {number} [options.stepTimeout]
 * @param {(info: object) => string} [options.snippet]  the code offered for an undefined step
 * @returns sandbox-playwright-gherkin's execution: on(event, …), result (a promise of the summary)
 */
export function runFeatures(features, options) {
	const { createWorld, macros = null, registry, tags, signal, stepTimeout, snippet } = options;
	return run(features, {
		registry: registry ?? stepRegistry({ macros }),
		createWorld,
		...(signal && { signal }),
		...(stepTimeout && { stepTimeout }),
		...(tags && { filter: { tags } }),
		...(snippet && { snippet })
	});
}

/**
 * What an editor marks in a feature file without running it: syntax errors, and steps that no sentence matches
 * (a run would call them undefined) or that several match (ambiguous).
 * @typedef {{ line: number, column?: number, type: "error" | "warning", text: string }} Mark
 * @returns {(source: string, macros?: string | null) => Mark[]}
 */
export function stepChecker() {
	let registry = null;
	let known;
	return (source, macros = null) => {
		if (!registry || known !== macros) {
			registry = stepRegistry({ macros });
			known = macros;
		}
		const { errors, scenarios } = parse(source);
		/** @type {Mark[]} */
		const marks = errors.map((e) => ({ line: e.line, column: e.column, type: "error", text: e.message.replace(/^\(\d+:\d+\): /, "") }));
		const seen = new Set();
		for (const step of scenarios.flatMap((s) => s.steps)) {
			if (seen.has(step.line)) continue; // Background steps come with every scenario
			seen.add(step.line);
			const matches = registry.match(step.text).length;
			const text = "No sentence of the steps says this: a run stops here.";
			if (matches === 0) marks.push({ line: step.line, type: "warning", text });
			if (matches > 1) marks.push({ line: step.line, type: "warning", text: `${matches} sentences match this step: a run stops here.` });
		}
		return marks;
	};
}

// the module itself, not the package's index (which brings Query along into a browser bundle)
/** @type {(gherkinDocument: object) => string} */
const pretty = /** @type {any} */ (prettyModule).default ?? prettyModule;
/**
 * The feature file in Cucumber's own layout (@cucumber/gherkin-utils): two spaces per level, tables aligned;
 * comments go to the indentation of the line they precede. Null while it does not parse.
 */
export function formatFeature(source) {
	const { errors, gherkinDocument } = parse(source);
	if (errors.length || !gherkinDocument) return null;
	const lines = pretty(gherkinDocument).split("\n");
	for (let i = lines.length - 1, next = ""; i >= 0; i--) {
		if (/^\s*#/.test(lines[i]) && !/^#\s*language:/.test(lines[i])) lines[i] = next + lines[i].trimStart();
		else if (lines[i].trim()) next = lines[i].match(/^\s*/)[0];
	}
	return lines.join("\n");
}

/** Is this feature disabled (@skip on its Feature line, or on a tag line right above it)? */
export function isDisabled(source) {
	const lines = source.split("\n");
	const at = lines.findIndex((l) => /^\s*Feature:/.test(l));
	if (at < 0) return false;
	for (let i = at - 1; i >= 0 && /^\s*(@|#|$)/.test(lines[i]); i--) {
		if (lines[i].trim().split(/\s+/).includes(SKIP_TAG)) return true;
	}
	return false;
}

/** The feature with @skip added (disabled) or removed (enabled). */
export function setDisabled(source, disabled) {
	if (isDisabled(source) === disabled) return source;
	const lines = source.split("\n");
	const at = lines.findIndex((l) => /^\s*Feature:/.test(l));
	if (at < 0) return source;
	if (disabled) {
		const indent = lines[at].match(/^\s*/)[0];
		const tagLine = at > 0 && /^\s*@/.test(lines[at - 1]) ? at - 1 : -1;
		if (tagLine >= 0) lines[tagLine] = `${lines[tagLine].trimEnd()} ${SKIP_TAG}`;
		else lines.splice(at, 0, `${indent}${SKIP_TAG}`);
	} else {
		for (let i = at - 1; i >= 0 && /^\s*(@|#|$)/.test(lines[i]); i--) {
			if (!/^\s*@/.test(lines[i])) continue;
			const kept = lines[i].trim().split(/\s+/).filter((t) => t !== SKIP_TAG);
			if (kept.length) lines[i] = `${lines[i].match(/^\s*/)[0]}${kept.join(" ")}`;
			else lines.splice(i, 1);
		}
	}
	return lines.join("\n");
}

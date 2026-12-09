// Macro steps: sentences of a repo, each made of core steps, without code (step tier 2).
//
//   steps/macros.feature
//     Feature: Our sentences
//       Scenario: I record a travel "<description>"
//         When I press the button "Create"
//         And I write "<description>" into "Description"
//
// The scenario's name is the new sentence; "<name>" in quotes is a parameter, used as <name> in its
// steps. Every step line must be a core step: checked when the file loads, so a typo fails at once.
// Data tables are not supported in macros. Remembered values ($name) work as in any step.
// No Node here (a browser bundle uses defineMacroText); macros.js adds reading the file.

import { CucumberExpression, ParameterTypeRegistry } from "@cucumber/cucumber-expressions";
import { stepList } from "./steps/index.js";

/** Macros of a macros.feature: [{ sentence, line, params, steps: [{ text, line }] }]. */
export function parseMacros(text, file = "macros.feature") {
	const macros = [];
	text.split("\n").forEach((raw, index) => {
		const line = raw.trim();
		const scenario = line.match(/^Scenario:\s*(.+)$/);
		if (scenario) {
			const params = [...scenario[1].matchAll(/"<([\w -]+)>"/g)].map((m) => m[1]);
			macros.push({ sentence: scenario[1].trim(), line: index + 1, params, steps: [] });
			return;
		}
		const step = line.match(/^(?:Given|When|Then|And|But|\*)\s+(.+)$/);
		if (step) {
			if (!macros.length) throw new Error(`${file}:${index + 1}: a step outside a macro (start one with Scenario: <sentence>)`);
			macros.at(-1).steps.push({ text: step[1], line: index + 1 });
		} else if (line.startsWith("|")) {
			throw new Error(`${file}:${index + 1}: data tables are not supported in macros`);
		}
	});
	return macros;
}

const escape = (value) => String(value).replace(/\\/g, "\\\\").replace(/"/g, "\\\"");

/** Matches a step text against the core steps (and earlier macros): { fn, args } or null. */
function matcher() {
	const registry = new ParameterTypeRegistry();
	const steps = stepList().map((s) => ({ ...s, compiled: new CucumberExpression(s.expression, registry) }));
	const match = (text) => {
		for (const step of steps) {
			const args = step.compiled.match(text);
			if (args) return { fn: step.fn, args: args.map((a) => a.getValue(null)) };
		}
		return null;
	};
	match.add = (expression, fn) => {
		steps.push({ keyword: "When", expression, fn, compiled: new CucumberExpression(expression, registry) });
	};
	return match;
}

/**
 * Registers the macros of a file as steps.
 * @param {{ When: (expression: string, fn: Function) => void }} keywords  playwright-bdd's When, or any Cucumber's
 */
export function defineMacroText({ When }, text, file = "macros.feature") {
	const macros = parseMacros(text, file);
	const match = matcher();
	for (const macro of macros) {
		// every line must be a core step: try it with stand-in values
		for (const step of macro.steps) {
			const sample = step.text.replace(/<([\w -]+)>/g, (all, name) => (macro.params.includes(name) ? "x" : all));
			if (!match(sample)) throw new Error(`${file}:${step.line}: "${step.text}" is not a step of ui5-playwright-gherkin`);
		}
		const expression = macro.sentence.replace(/"<[\w -]+>"/g, "{string}");
		const run = async ({ ui5, page }, ...values) => {
			ui5.stepParts = macro.steps.length; // the step time limit counts each line
			for (const step of macro.steps) {
				const text = step.text.replace(/<([\w -]+)>/g, (all, name) => {
					const at = macro.params.indexOf(name);
					return at < 0 ? all : escape(values[at]);
				});
				const found = match(text);
				try {
					await found.fn({ ui5, page }, ...found.args);
				} catch (error) {
					error.message = `${macro.sentence} → ${text}: ${error.message}`;
					throw error;
				}
			}
		};
		// playwright-bdd reads the fixtures from the function's parameters and its length
		Object.defineProperty(run, "length", { value: 1 + macro.params.length });
		When(expression, run);
		match.add(expression, run);
	}
	return macros;
}

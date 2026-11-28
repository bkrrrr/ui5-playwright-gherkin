// Macro files that are wrong fail when they load, with the file and line.
import { test, expect } from "@playwright/test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineMacros, parseMacros } from "../../src/macros.js";

const file = (text) => {
	const path = join(mkdtempSync(join(tmpdir(), "macros-")), "macros.feature");
	writeFileSync(path, text);
	return path;
};

test("a macro's sentence and parameters", () => {
	const [macro] = parseMacros("Feature: M\n\tScenario: I log the \"<what>\"\n\t\tWhen I write \"<what>\" into \"Note\"\n");
	expect(macro.sentence).toBe("I log the \"<what>\"");
	expect(macro.params).toEqual(["what"]);
	expect(macro.steps.map((s) => s.text)).toEqual(["I write \"<what>\" into \"Note\""]);
});

test("a line that is not a core step fails at load, naming file and line", () => {
	const path = file("Feature: M\n\tScenario: I do it\n\t\tWhen I press the button \"A\"\n\t\tAnd I wave at the screen\n");
	expect(() => defineMacros({ When: () => {} }, path)).toThrow(/macros\.feature:4: "I wave at the screen" is not a step/);
});

test("data tables are refused", () => {
	expect(() => parseMacros("Feature: M\n\tScenario: I fill\n\t\tWhen I press \"A\"\n\t\t| a |\n", "m.feature")).toThrow(/m\.feature:4: data tables/);
});

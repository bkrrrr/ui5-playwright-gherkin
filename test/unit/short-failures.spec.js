import { expect, test } from "@playwright/test";
import { firstErrorLine, formatFailure, formatTitlePath } from "../../src/reporters/short-failures.js";

test("formats sample feature titlePath as [project] sample: <library>/<Sample>", () => {
	expect(formatTitlePath([
		"",
		"features",
		".features-gen/test/features/samples/sap.m/ActionListItem.feature.spec.js",
		"Sample sap.m/ActionListItem",
		"sap.m/ActionListItem shows its controls and reacts"
	])).toBe("[features] sample: sap.m/ActionListItem");
});

test("formats non-sample feature and unit titlePaths cleanly", () => {
	expect(formatTitlePath([
		"",
		"features",
		".features-gen/test/features/steps/press.feature.spec.js",
		"Press",
		"Pressing a button"
	])).toBe("[features] Press › Pressing a button");

	expect(formatTitlePath([
		"",
		"unit",
		"test/unit/dom.spec.js",
		"an ambiguous target fails and says how to pick one"
	])).toBe("[unit] an ambiguous target fails and says how to pick one");
});

test("extracts the first error line without ANSI codes", () => {
	expect(firstErrorLine({
		message: "\x1b[31mError: button \"Add randomized product\" not found\x1b[39m\n\n  at ..."
	})).toBe("Error: button \"Add randomized product\" not found");
});

test("formats a failed sample step with title, step text, and first error line", () => {
	const fakeTest = /** @type {any} */ ({
		titlePath: () => [
			"",
			"features",
			".features-gen/test/features/samples/sap.m/ActionListItem.feature.spec.js",
			"Sample sap.m/ActionListItem",
			"sap.m/ActionListItem shows its controls and reacts"
		]
	});
	const fakeResult = /** @type {any} */ ({
		steps: [
			{ category: "test.step", title: "Given I open the site \"sap.m/ActionListItem\"" },
			{
				category: "test.step",
				title: "And I should see the button \"Add randomized product\"",
				error: {
					message: "Error: button \"Add randomized product\" not found (waited 10000 ms).\nVisible buttons: \"Reject\""
				}
			}
		]
	});
	expect(formatFailure(fakeTest, fakeResult)).toBe([
		"[features] sample: sap.m/ActionListItem",
		"  And I should see the button \"Add randomized product\"",
		"  Error: button \"Add randomized product\" not found (waited 10000 ms)."
	].join("\n"));
});

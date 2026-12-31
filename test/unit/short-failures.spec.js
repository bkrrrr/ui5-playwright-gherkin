import { expect, test } from "./test.js";
import ShortFailuresReporter, { firstErrorLine, formatFailure, formatTitlePath } from "../../src/reporters/short-failures.js";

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

test("a failure without a step shows its own error; without any error, the test", () => {
	const failed = /** @type {any} */ ({ titlePath: () => ["", "", "a.spec.js"] });
	expect(formatFailure(failed, /** @type {any} */ ({ steps: [], error: { message: "Error: late" } }))).toBe("a.spec.js\n  Error: late");
	expect(formatFailure(failed, /** @type {any} */ ({ errors: [] }))).toBe("a.spec.js");
});

test("a whole run: a mark per passed test, then the failures and the counts", () => {
	const printed = [], { log, error } = console, write = process.stdout.write;
	const reporter = new ShortFailuresReporter();
	const testCase = (id, outcome) => ({ id, retries: 1, results: [{}], outcome: () => outcome, titlePath: () => ["", "unit", "a.spec.js", id] });
	const [good, flaky, bad, skipped] = [testCase("good", "expected"), testCase("flaky", "flaky"), testCase("bad", "unexpected"), testCase("skipped", "skipped")];
	const run = /** @type {any} */ ({ allTests: () => [good, flaky, bad, skipped, { results: [] }] });
	const end = (of, status, retry = 0) => reporter.onTestEnd(/** @type {any} */ (of), /** @type {any} */ ({ status, retry, error: { message: "Error: no" } }));
	console.log = console.error = (line) => printed.push(line);
	process.stdout.write = (text) => printed.push(text) > 0;
	try {
		reporter.onBegin(/** @type {any} */ ({}), run);
		end(good, "passed");
		reporter.onError({ message: "Error: outside a test" });
		end(flaky, "failed");
		end(flaky, "passed", 1);
		end(bad, "failed", 1);
		end(skipped, "skipped");
		reporter.onEnd(/** @type {any} */ ({ duration: 1234 }));
		reporter.onBegin(/** @type {any} */ ({}), /** @type {any} */ ({ allTests: () => [] }));
		reporter.onEnd(/** @type {any} */ ({ duration: 0 }));
	} finally {
		Object.assign(console, { log, error });
		process.stdout.write = write;
	}
	expect(reporter.printsToStdio()).toBe(true);
	expect(printed).toEqual(["✓", "\n", "Error: outside a test", "✓", "\n", "\n[unit] bad\n  Error: no",
		"\n1 passed, 1 failed, 1 flaky, 1 skipped (1.2s)", "\n0 tests (0.0s)"]);
});

// Short, readable terminal output for Playwright runs: one checkmark per passing test,
// and for each failure only `[project] sample: <library>/<Sample>` (or suite/test title),
// the failing Gherkin step, and the first line of the error.

/** @typedef {import("@playwright/test/reporter").Reporter} Reporter */
/** @typedef {import("@playwright/test/reporter").Suite} Suite */
/** @typedef {import("@playwright/test/reporter").TestCase} TestCase */
/** @typedef {import("@playwright/test/reporter").TestResult} TestResult */
/** @typedef {import("@playwright/test/reporter").TestError} TestError */
/** @typedef {import("@playwright/test/reporter").FullConfig} FullConfig */
/** @typedef {import("@playwright/test/reporter").FullResult} FullResult */

const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g");

/** @param {string} text */
function stripAnsi(text) {
	return text.replace(ANSI, "");
}

/**
 * Formats a test's titlePath into a single concise line:
 * - Sample features (`Sample sap.m/ActionListItem`): `[features] sample: sap.m/ActionListItem`
 * - Other tests: `[project] Suite › Test`
 * @param {string[]} titlePath
 * @returns {string}
 */
export function formatTitlePath(titlePath) {
	const [, project, file, ...titles] = titlePath;
	const prefix = project ? `[${project}] ` : "";
	if (titles[0]?.startsWith("Sample ")) {
		return `${prefix}sample: ${titles[0].slice("Sample ".length)}`;
	}
	return `${prefix}${titles.length ? titles.join(" › ") : (file || "(unnamed)")}`;
}

/**
 * First non-empty line of a Playwright TestError without ANSI escape codes.
 * @param {import("@playwright/test/reporter").TestError | undefined} error
 * @returns {string}
 */
export function firstErrorLine(error) {
	const text = stripAnsi(error?.message ?? error?.value ?? "");
	return text.split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? "";
}

/**
 * Failing Gherkin steps (`test.step`) in a TestResult, or the test-level error if none failed in a step.
 * @param {import("@playwright/test/reporter").TestResult} result
 * @returns {Array<{ step: string | null, error: import("@playwright/test/reporter").TestError }>}
 */
export function failedSteps(result) {
	const stepErrors = (result.steps ?? [])
		.filter((step) => step.category === "test.step" && step.error)
		.map((step) => ({ step: step.title, error: step.error }));
	if (stepErrors.length) {
		return stepErrors;
	}
	const error = result.error ?? result.errors?.[0];
	return error ? [{ step: null, error }] : [];
}

/**
 * Formats one failed test into short lines: title, then for each failed step the step text and first error line.
 * @param {import("@playwright/test/reporter").TestCase} test
 * @param {import("@playwright/test/reporter").TestResult} result
 * @returns {string}
 */
export function formatFailure(test, result) {
	const header = formatTitlePath(test.titlePath());
	const items = failedSteps(result);
	if (!items.length) {
		return header;
	}
	return items.map(({ step, error }) => {
		const lines = [header];
		if (step) lines.push(`  ${step}`);
		const message = firstErrorLine(error);
		if (message) lines.push(`  ${message}`);
		return lines.join("\n");
	}).join("\n\n");
}

/** @implements {Reporter} */
export default class ShortFailuresReporter {
	constructor() {
		/** @type {Suite | null} */
		this.suite = null;
		/** @type {Map<string, { test: TestCase, result: TestResult }>} */
		this.failures = new Map();
		this.printedDots = false;
	}

	printsToStdio() {
		return true;
	}

	/**
	 * @param {FullConfig} _config
	 * @param {Suite} suite
	 */
	onBegin(_config, suite) {
		this.suite = suite;
		this.failures.clear();
		this.printedDots = false;
	}

	/**
	 * @param {TestCase} test
	 * @param {TestResult} result
	 */
	onTestEnd(test, result) {
		if (result.status === "passed") {
			this.failures.delete(test.id);
			process.stdout.write("✓");
			this.printedDots = true;
			return;
		}
		if (result.status !== "skipped" && result.retry >= test.retries) {
			this.failures.set(test.id, { test, result });
		}
	}

	/** @param {import("@playwright/test/reporter").TestError} error */
	onError(error) {
		if (this.printedDots) {
			process.stdout.write("\n");
			this.printedDots = false;
		}
		const line = firstErrorLine(error);
		if (line) console.error(line);
	}

	/** @param {import("@playwright/test/reporter").FullResult} result */
	onEnd(result) {
		if (this.printedDots) {
			process.stdout.write("\n");
			this.printedDots = false;
		}
		for (const { test, result: failedResult } of this.failures.values()) {
			console.log(`\n${formatFailure(test, failedResult)}`);
		}
		const tests = this.suite?.allTests() ?? [];
		const counts = { expected: 0, unexpected: 0, flaky: 0, skipped: 0 };
		for (const test of tests) {
			if (test.results.length) {
				counts[test.outcome()]++;
			}
		}
		const parts = [
			counts.expected && `${counts.expected} passed`,
			counts.unexpected && `${counts.unexpected} failed`,
			counts.flaky && `${counts.flaky} flaky`,
			counts.skipped && `${counts.skipped} skipped`
		].filter(Boolean);
		const duration = `${(result.duration / 1000).toFixed(1)}s`;
		console.log(`\n${parts.join(", ") || "0 tests"} (${duration})`);
	}
}

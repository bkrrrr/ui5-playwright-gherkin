// ui5-playwright-gherkin coverage <command>: runs a repo's tests and says which of its code they run.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { FOLDER, linesRun, reportOf, settingsOf } from "./report.js";

/**
 * Runs the tests; their counts are added to those there.
 * @param {string} repo  @param {string[]} command
 * @returns {Promise<number>} the tests' exit code
 */
async function count(repo, [command = "", ...args]) {
	const counts = mkdtempSync(join(tmpdir(), "ui5-coverage-"));
	const { status } = spawnSync(command, args, { cwd: repo, stdio: "inherit", env: {
		...process.env, UI5_COVERAGE: repo, NODE_V8_COVERAGE: counts,
		PATH: `${join(repo, "node_modules/.bin")}${delimiter}${process.env.PATH}`
	} });
	await (await reportOf(repo)).addFromDir(counts);
	rmSync(counts, { recursive: true, force: true });
	return status ?? 1;
}

/** Whether every part of the repo has enough of its lines run */
async function isEnough(repo) {
	const { lines: least, parts } = settingsOf(repo), result = await (await reportOf(repo)).generate();
	const found = parts.map((part) => ({ part, ...linesRun(result, part) }));
	for (const { part, percent } of found) {
		console.log(`The tests run ${percent} % of the lines${part && ` of ${part}`}, at least ${least} % is wanted`);
	}
	console.log(`Which ones: ${FOLDER}/index.html`);
	return found.every(({ percent }) => percent >= least);
}

/**
 * Fails when the tests fail, or run too little of the code.
 * @param {string} repo
 * @param {string[]} command  the tests; none: the counts there are judged
 * @param {{ judge?: boolean }} [options]  judge: false only counts, for tests that run in several CI jobs
 * @returns {Promise<number>} the exit code
 */
export async function coverage(repo, command, { judge = true } = {}) {
	if (judge && command.length) rmSync(join(repo, FOLDER), { recursive: true, force: true });
	const status = command.length ? await count(repo, command) : 0;
	return status || (!judge || await isEnough(repo) ? 0 : 1);
}

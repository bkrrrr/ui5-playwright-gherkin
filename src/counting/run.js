// ui5-playwright-gherkin coverage <command>: runs a repo's tests and says which of its code they run.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { compiledTexts, compilingTo } from "./compiled.js";
import { FOLDER, linesRun, notRunYet, reportOf, settingsOf } from "./report.js";

/** What Node counted in one process: the counts of a compiled file are those of the compiled text */
function countsOf(process, compiled) {
	const { result, "source-map-cache": maps = {} } = JSON.parse(readFileSync(process, "utf8"));
	return result.filter(({ url }) => url.startsWith("file:") && existsSync(fileURLToPath(url))).map((script) => {
		const file = readFileSync(fileURLToPath(script.url), "utf8"), sourceMap = maps[script.url]?.data ?? undefined;
		const [source = file] = (sourceMap && compiled.get(file)) || [];
		return { ...script, sourceMap, source };
	});
}

/**
 * Runs the tests; their counts are added to those there.
 * @param {string} repo  @param {string[]} command
 * @returns {Promise<number>} the tests' exit code
 */
async function count(repo, [command = "", ...args]) {
	const folder = mkdtempSync(join(tmpdir(), "ui5-coverage-"));
	const counts = join(folder, "counts"), compiledTo = join(folder, "compiled");
	for (const path of [counts, compiledTo]) mkdirSync(path);
	const { status } = spawnSync(command, args, { cwd: repo, stdio: "inherit", env: {
		...process.env, UI5_COVERAGE: repo, NODE_V8_COVERAGE: counts, ...compilingTo(compiledTo),
		PATH: `${join(repo, "node_modules/.bin")}${delimiter}${process.env.PATH}`
	} });
	const report = await reportOf(repo), compiled = compiledTexts(compiledTo);
	for (const process of readdirSync(counts)) await report.add(countsOf(join(counts, process), compiled));
	rmSync(folder, { recursive: true, force: true });
	return status ?? 1;
}

/** Whether every part of the repo has enough of its lines run */
async function isEnough(repo) {
	const { lines: least, parts } = settingsOf(repo), report = await reportOf(repo), named = notRunYet(repo);
	if (named.length) await report.add(named);
	const result = await report.generate();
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
	const enough = !judge || await isEnough(repo);
	return status || (enough ? 0 : 1);
}

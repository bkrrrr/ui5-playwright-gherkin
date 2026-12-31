// Counting in the browser which of a repo's code runs. Only while `ui5-playwright-gherkin coverage` runs the tests;
// otherwise nothing happens here.
import { globSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { fileOf, isCode, reportOf, settingsOf } from "./report.js";

/** The repo being counted, if one is */
export const countedRepo = () => process.env.UI5_COVERAGE ?? null;

const start = (page) => page.coverage.startJSCoverage({ resetOnNavigation: false, reportAnonymousScripts: true });

/** The code of a repo: path → text */
const sources = new Map();
function sourcesOf(repo) {
	if (!sources.has(repo)) {
		const settings = settingsOf(repo), root = resolve(repo);
		const paths = globSync(settings.code.map((folder) => `${folder}/**/*`), { cwd: root })
			.filter((path) => isCode(settings, path));
		sources.set(repo, paths.map((path) => ({ file: join(root, path), text: readFileSync(join(root, path), "utf8") })));
	}
	return sources.get(repo);
}

/**
 * A function given to page.evaluate(): the browser knows its text only. It is counted in the file that has it; the
 * rest of the file did not run here.
 */
function evaluated(repo, { source = "", functions }) {
	const text = source.replace(/^\(((?:async )?function\b[^]*)\)$/, "$1"), before = source.indexOf(text);
	if (!/^(?:async\s|function\b|\(|[\w$]+\s*=>)/.test(text)) return null;
	const { file, text: whole } = sourcesOf(repo).find((ours) => ours.text.includes(text)) ?? {};
	if (!file) return null;
	const at = whole.indexOf(text), last = at + text.length;
	const moved = (offset) => Math.min(Math.max(offset - before, 0) + at, last);
	const around = { functionName: "", isBlockCoverage: true, ranges: [
		{ startOffset: 0, endOffset: whole.length, count: 1 },
		{ startOffset: 0, endOffset: at, count: 0 },
		{ startOffset: last, endOffset: whole.length, count: 0 }
	] };
	return { url: pathToFileURL(file).href, source: whole, functions: [around, ...functions.slice(1).map((fn) => ({
		...fn, ranges: fn.ranges.map((range) => ({
			...range, startOffset: moved(range.startOffset), endOffset: moved(range.endOffset) }))
	}))] };
}

async function save(page, repo) {
	const ours = (await page.coverage.stopJSCoverage()).map((script) => {
		const file = fileOf(repo, script.url);
		return file ? { ...script, url: pathToFileURL(file).href } : evaluated(repo, script);
	}).filter((entry) => entry !== null);
	if (ours.length) await (await reportOf(repo)).add(ours);
}

/** The pages that save their counts before they load the next one: scenarios may share a page */
const counted = new WeakSet();

/**
 * Counts in a page from now on. The browser forgets what a page counted when it loads the next one: it is saved before.
 * @param {import("@playwright/test").Page} page
 */
export async function startCounting(page) {
	const repo = countedRepo();
	if (!repo) return;
	await start(page);
	if (counted.has(page)) return;
	counted.add(page);
	for (const load of ["goto", "reload"]) {
		const original = page[load].bind(page);
		page[load] = async (...args) => {
			await save(page, repo);
			await start(page);
			return original(...args);
		};
	}
}

/**
 * Before the page closes
 * @param {import("@playwright/test").Page} page
 */
export async function saveCounts(page) {
	const repo = countedRepo();
	if (repo) await save(page, repo);
}

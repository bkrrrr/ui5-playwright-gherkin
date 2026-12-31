// Counting in the browser which of a repo's code runs. Only while `ui5-playwright-gherkin coverage` runs the tests;
// otherwise nothing happens here.
import { globSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { compiledTexts } from "./compiled.js";
import { fileOf, isCode, reportOf, settingsOf } from "./report.js";

/** The repo being counted, if one is */
export const countedRepo = () => process.env.UI5_COVERAGE ?? null;

/** The repo whose code this page counts: only Chromium can */
const repoOf = (page) => {
	const browser = page.context().browser()?.browserType().name() ?? "chromium";
	return browser === "chromium" ? countedRepo() : null;
};

const start = (page) => page.coverage.startJSCoverage({ resetOnNavigation: false, reportAnonymousScripts: true });

/** The code of a repo: address and text */
const files = new Map();
function filesOf(repo) {
	if (!files.has(repo)) {
		const settings = settingsOf(repo);
		const paths = globSync(settings.code.map((folder) => `${folder}/**/*`), { cwd: repo })
			.filter((path) => isCode(settings, path)).map((path) => join(resolve(repo), path));
		files.set(repo, paths.map((path) => ({ url: pathToFileURL(path).href, text: readFileSync(path, "utf8") })));
	}
	return files.get(repo);
}

/** The file that has a piece of code, as it is or as Playwright compiled it; each code is looked for once */
const found = new Map();
function fileWith(repo, code) {
	if (!found.has(code)) {
		const compiled = compiledTexts();
		const versions = filesOf(repo).flatMap(({ url, text }) =>
			[text, ...compiled.get(text) ?? []].map((version) => ({ url, text: version })));
		found.set(code, versions.find(({ text }) => code && text.includes(code)) ?? {});
	}
	return found.get(code);
}

/**
 * A function given to page.evaluate(), or to addInitScript() (there Playwright puts one of its own around it): the
 * browser knows its text only. It is counted in the file that has it; the rest of the file did not run here.
 */
function evaluated(repo, { source = "", functions }) {
	if (source.startsWith("((utilityScript")) return []; // Playwright's own call, around every evaluate()
	for (const { ranges: [given] } of functions.slice(1, 3)) {
		const code = source.slice(given.startOffset, given.endOffset);
		const { url, text } = fileWith(repo, code);
		if (!text) continue;
		const at = text.indexOf(code), moved = at - given.startOffset, end = at + code.length;
		const isInside = ({ ranges: [range] }) =>
			range.startOffset >= given.startOffset && range.endOffset <= given.endOffset;
		const rest = [[0, at], [end, text.length]].filter(([from, to]) => from < to)
			.map(([startOffset, endOffset]) => ({ startOffset, endOffset, count: 0 }));
		return [{ url, source: text, functions: [
			{ functionName: "", isBlockCoverage: true, ranges: [
				{ startOffset: 0, endOffset: text.length, count: 1 },
				...rest
			] },
			...functions.slice(1).filter(isInside).map((fn) => ({ ...fn, ranges: fn.ranges.map((range) => ({
				...range, startOffset: range.startOffset + moved, endOffset: range.endOffset + moved
			})) }))
		] }];
	}
	return [];
}

async function save(page, repo) {
	const ours = (await page.coverage.stopJSCoverage()).flatMap((script) => {
		if (!URL.canParse(script.url)) return evaluated(repo, script);
		const file = fileOf(repo, script.url);
		return file ? { ...script, url: pathToFileURL(file).href } : [];
	});
	if (ours.length) await (await reportOf(repo)).add(ours);
}

/** The pages that save their counts before they load the next one: scenarios may share a page */
const counted = new WeakSet();

/**
 * Counts in a page from now on. The browser forgets what a page counted when it loads the next one: it is saved before.
 * @param {import("@playwright/test").Page} page
 */
export async function startCounting(page) {
	const repo = repoOf(page);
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
	const repo = repoOf(page);
	if (repo) await save(page, repo);
}

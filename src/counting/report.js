// Which of a repo's own code its tests run, in Node and in the browser: the settings and the report.
//
// The repo says in its package.json what its code is:
//   "coverage": { "code": ["webapp"], "not": ["webapp/test"], "served": { "/": "webapp" }, "lines": 98 }
//   code    folders with the code, or single files; "not": folders and files in them that are none
//   served  where the browser gets it: address → folder
//   lines   percent of the lines that a test must run (the report also marks the lines of which only a part ran)
//   parts   folders that must each reach it, for a repo of several packages; without it, the repo as a whole
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { mapIn } from "./compiled.js";

/** Where the counts and the report of a repo go */
export const FOLDER = "test-results/coverage";

const CODE = new Set([".js", ".mjs", ".cjs", ".ts"]);
const slashed = (path) => path.split("\\").join("/");
const isIn = (path, folders) => folders.some((folder) => path === folder || path.startsWith(`${folder}/`));

/**
 * @typedef {object} CoverageSettings
 * @property {string[]} code
 * @property {string[]} not
 * @property {Record<string, string>} served
 * @property {number} lines
 * @property {string[]} parts
 */

/** @param {string} repo  its folder @returns {CoverageSettings} */
export function settingsOf(repo) {
	const { coverage } = JSON.parse(readFileSync(join(repo, "package.json"), "utf8"));
	if (!coverage?.code) {
		throw new Error(`${join(repo, "package.json")} says nothing about its code: "coverage": { "code": ["webapp"] }`);
	}
	return { not: [], served: {}, lines: 98, parts: [""], ...coverage };
}

/** Whether a path, relative to the repo, is code that has to be tested */
export function isCode({ code, not }, path) {
	return CODE.has(extname(path)) && !path.endsWith(".d.ts") && !path.split("/").includes("node_modules")
		&& isIn(path, code) && !isIn(path, not);
}

const isFolder = (path) => statSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false;

/** Code that is named by itself, not by its folder: nothing of it has run until a count says so */
export const notRunYet = (repo) => settingsOf(repo).code.map((path) => join(resolve(repo), path))
	.filter((path) => existsSync(path) && !isFolder(path))
	.map((path) => ({ url: pathToFileURL(path).href, type: "js", source: readFileSync(path, "utf8"), empty: true }));

/** The report of a repo: what was counted so far, with the code no test has loaded */
export async function reportOf(repo) {
	const { CoverageReport } = await import("monocart-coverage-reports");
	const { default: MagicString } = await import("magic-string");
	const settings = settingsOf(repo), folder = resolve(repo);
	const isOurs = (path) => isCode(settings, slashed(isAbsolute(path) ? relative(folder, path) : path));
	const served = Object.values(settings.served).map((from) => join(folder, from));
	return new CoverageReport({
		name: "coverage",
		outputDir: join(repo, FOLDER),
		baseDir: folder,
		clean: false,
		logging: "error",
		// a built file is none of ours, but the sources it is made of are
		entryFilter: ({ url }) => url.startsWith("file:") &&
			(isOurs(fileURLToPath(url)) || served.includes(dirname(fileURLToPath(url)))),
		sourceFilter: isOurs,
		all: { dir: settings.code.map((from) => join(repo, from)).filter(isFolder), filter: isOurs },
		// transpiled TypeScript names its source without the folder;
		// a file by itself gets a map onto itself: its counts merge with those of a bundle only when both have one
		onEntry(entry) {
			const map = entry.sourceMap ? null : mapIn(entry.source);
			if (map) {
				entry.sourceMap = { ...map, sources: map.sources.map((source) => new URL(source, entry.url).href) };
			}
			if (entry.sourceMap || entry.source.includes("sourceMappingURL=")) return;
			entry.sourceMap = new MagicString(entry.source)
				.generateMap({ source: entry.url, includeContent: true, hires: "boundary" });
		},
		reports: ["v8", "v8-json", "console-details"]
	});
}

/**
 * How much of the code a report's result says was run: V8 counts 0 for a line of which nothing ran.
 * @param {{ files: import("monocart-coverage-reports").CoverageFile[] }} result
 * @param {string} [part]  only the files of this folder
 * @returns {{ percent: number, total: number, open: Record<string, number[]> }}  open: file → its lines no test has run
 */
export function linesRun({ files }, part = "") {
	const open = {};
	let total = 0;
	for (const { sourcePath, data } of files) {
		if (part && !isIn(sourcePath, [part])) continue;
		const lines = Object.entries(data.lines);
		total += lines.length;
		const missed = lines.filter(([, count]) => count === 0).map(([line]) => Number(line));
		if (missed.length) open[sourcePath] = missed;
	}
	const run = total - Object.values(open).flat().length;
	return { percent: total ? Math.floor((run / total) * 10_000) / 100 : 100, total, open };
}

/** The file behind an address of the page, if it is the repo's code */
export function fileOf(repo, address) {
	if (!URL.canParse(address)) return null;
	const { pathname } = new URL(address), served = Object.entries(settingsOf(repo).served);
	const [from, folder] = served.sort(([a], [b]) => b.length - a.length)
		.find(([start]) => pathname.startsWith(start)) ?? [];
	const file = folder && join(resolve(repo), folder, decodeURIComponent(pathname.slice(from.length)));
	// a TypeScript file is served as JavaScript
	return file && (existsSync(file) || existsSync(file.replace(/\.js$/, ".ts"))) ? file : null;
}

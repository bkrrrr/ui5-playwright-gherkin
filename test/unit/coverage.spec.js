// Which code a repo's tests run (ui5-playwright-gherkin coverage), in small repos written here.
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import MagicString from "magic-string";
import { fileOf, isCode, linesRun, reportOf, saveCounts, settingsOf, startCounting } from "../../src/counting.js";
import { repo } from "./repo.js";
import { expect, test } from "./test.js";

const BIN = join(import.meta.dirname, "../../bin/ui5-playwright-gherkin.js");

const settings = (coverage) => JSON.stringify({ type: "module", coverage });
const reported = (dir) => JSON.parse(readFileSync(join(dir, "test-results/coverage/coverage-report.json"), "utf8"));
const TWICE = "export const twice = (n) => n * 2;\nexport function never() {\n\treturn 1;\n}\n";
const USES = "import { twice } from './src/twice.js';\ntwice(1);\n";
const command = (cwd, ...args) => new Promise((done) => {
	execFile(process.execPath, [BIN, "coverage", ...args], { cwd },
		(error, stdout, stderr) => done({ code: error?.code ?? 0, out: stdout + stderr }));
});

test("the command: fine, too little of the code, a failing test, a command that is not there", async () => {
	const files = (lines, script) => ({
		"package.json": settings({ code: ["src"], lines }), "src/twice.js": TWICE, "run.js": script
	});
	const [fine, little, failing, none] = await Promise.all([
		command(repo(files(20, USES)), "node", "run.js"),
		command(repo(files(undefined, USES)), "node", "run.js"),
		command(repo(files(20, `${USES}process.exitCode = 3;`)), "node", "run.js"),
		command(repo(files(20, USES)), "not-a-command")
	]);
	expect(fine.code, fine.out).toBe(0);
	expect(little.code).toBe(1);
	expect(little.out).toMatch(/The tests run [\d.]+ % of the lines, at least 98 % is wanted/);
	expect(failing.code).toBe(3);
	expect(none.code).toBe(1);
});

test("parts: each has to reach it; --count adds up the runs of several CI jobs, the last one judges", async () => {
	const dir = repo({
		"package.json": settings({ code: ["a/src", "b/src"], parts: ["a", "b"], lines: 90 }),
		"a/src/a.js": "export const one = 1;\n", "b/src/b.js": TWICE,
		"a.js": "import './a/src/a.js';\n",
		"b.js": "import { never, twice } from './b/src/b.js';\ntwice(1);\nif (process.argv[2]) never();\n"
	});
	expect((await command(dir, "--count", "node", "a.js")).code).toBe(0);
	expect((await command(dir, "--count", "node", "b.js")).out).toBe("");
	const early = await command(dir);
	expect(early.code).toBe(1);
	expect(early.out).toContain("100 % of the lines of a,");
	expect(early.out).toContain("50 % of the lines of b,");
	await command(dir, "--count", "node", "a.js");
	await command(dir, "--count", "node", "b.js", "all");
	expect(await command(dir)).toMatchObject({ code: 0, out: expect.stringContaining("100 % of the lines of b,") });
	expect(existsSync(join(dir, "test-results/coverage/index.html"))).toBe(true);
});

test("single files are code, too, whether a test loads them or not", async () => {
	const dir = repo({ "package.json": settings({ code: ["src/twice.js", "other.js"] }), "src/twice.js": TWICE,
		"src/not-named.js": TWICE, "other.js": "export const other = 1;\n", "run.js": USES });
	expect((await command(dir, "node", "run.js")).code).toBe(1);
	expect(linesRun(reported(dir))).toMatchObject({ open: { "src/twice.js": [3, 4], "other.js": [1] } });
	expect(reported(dir).files).toHaveLength(2);
});

test("Playwright compiles what it loads: the counts are the same as in Node", async () => {
	const source = `// a comment
export function used(n) {
	if (n > 100) {
		return "big";
	}
	return [1, 2].map((x) => {
		return x * n;
	});
}
`;
	const files = { "package.json": settings({ code: ["src"] }), "src/used.js": source,
		"playwright.config.js": "export default {};\n", "run.js": "import { used } from './src/used.js';\nused(1);\n",
		"used.spec.js": "import { test } from '@playwright/test';\nimport { used } from './src/used.js';\ntest('it', () => { used(1); });\n" };
	const [node, playwright] = [repo(files), repo(files)];
	await Promise.all([command(node, "node", "run.js"), command(playwright, "npx", "playwright", "test")]);
	const { files: [{ data: { lines } }] } = reported(node);
	expect(lines).toMatchObject({ 3: "1/2", 4: 0, 7: 2 });
	expect(reported(playwright).files[0].data.lines).toEqual(lines);
});

test("what is code: the repo says so", () => {
	const all = { code: ["webapp"], not: ["webapp/test"] };
	const paths = ["webapp/a.js", "webapp/a.ts", "webapp/a.d.ts", "webapp/a.xml", "webapp/test/a.js", "src/a.js",
		"webapp/node_modules/a.js"];
	expect(paths.filter((path) => isCode(all, path))).toEqual(["webapp/a.js", "webapp/a.ts"]);
	expect(() => settingsOf(repo({ "package.json": "{}" }))).toThrow(/says nothing about its code/);
});

test("the file behind an address of the page", () => {
	const dir = repo({ "package.json": settings({ code: ["webapp"], served: { "/": "webapp", "/lib/": "lib" } }), "webapp/a.js": "", "webapp/b.ts": "", "lib/c.js": "" });
	expect(fileOf(dir, "http://localhost/a.js?x=1")).toEqual(join(dir, "webapp/a.js"));
	expect(fileOf(dir, "http://localhost/b.js")).toEqual(join(dir, "webapp/b.js"));
	expect(fileOf(dir, "http://localhost/lib/c.js")).toEqual(join(dir, "lib/c.js"));
	expect(fileOf(dir, "http://localhost/none.js")).toEqual(null);
	expect(fileOf(dir, "evaluate")).toEqual(null);
});

const PAGE = `function first() {
	return 1;
}
function second() {
	return 2;
}
location.hash ? second() : first();
`;

test.describe("in the page", () => {
	const counting = process.env.UI5_COVERAGE;
	test.afterEach(() => {
		if (counting) process.env.UI5_COVERAGE = counting;
		else delete process.env.UI5_COVERAGE;
	});

	test("its counts, over a reload and a second page; nothing happens in a plain test run", async ({ browser }) => {
		const dir = repo({
			"package.json": settings({ code: ["webapp"], served: { "/": "webapp" } }), "webapp/a.js": PAGE
		});
		const server = createServer((req, res) => (req.url === "/a.js"
			? res.setHeader("content-type", "text/javascript").end(PAGE)
			: res.setHeader("content-type", "text/html").end("<script src=a.js></script>")));
		await new Promise((done) => server.listen(0, "127.0.0.1", done));
		const page = await browser.newPage(), url = `http://127.0.0.1:${server.address().port}/`;
		delete process.env.UI5_COVERAGE;
		await startCounting(page);
		await saveCounts(page);
		expect(existsSync(join(dir, "test-results"))).toBe(false);
		process.env.UI5_COVERAGE = dir;
		await startCounting(page);
		await page.goto(url);
		await page.goto(`${url}#second`);
		await page.reload();
		await saveCounts(page);
		await page.close();
		server.closeAllConnections();
		server.close();
		expect(linesRun(await (await reportOf(dir)).generate())).toEqual({ percent: 100, total: 7, open: {} });
	});

	test("functions given to the page count in the file that has them, compiled by Playwright or not", async ({ browser }) => {
		const files = {
			"package.json": settings({ code: ["src"] }),
			"src/ask.js": `export function ask(more) {
	if (more) {
		return 2;
	}
	return [1].map((n) => n)[0];
}
export const watch = (name) => {
	window[name] = 1;
};
export function never() {
	return 3;
}
`,
			"playwright.config.js": "export default {};\n",
			"ask.spec.js": `import { test } from "@playwright/test";
import { saveCounts, startCounting } from ${JSON.stringify(new URL("../../src/counting.js", import.meta.url).href)};
import { ask, watch } from "./src/ask.js";
test("it", async ({ page }) => {
	await startCounting(page);
	await page.addInitScript(watch, "seen");
	await page.goto("about:blank");
	await page.evaluate(ask, false);
	await page.evaluate(() => "not in this repo");
	await page.evaluate("1 + 1");
	await saveCounts(page);
});
`
		};
		const compiled = repo(files);
		const { out } = await command(compiled, "npx", "playwright", "test");
		expect(out).toContain("1 passed");
		expect(linesRun(reported(compiled)).open["src/ask.js"]).toEqual([3, 4, 11, 12]);

		const plain = repo(files);
		process.env.UI5_COVERAGE = plain;
		const [, ask] = files["src/ask.js"].match(/^export (function ask[^]*?\n\})/);
		const page = await browser.newPage();
		await startCounting(page);
		await page.evaluate(new Function(`return ${ask}`)(), false);
		await saveCounts(page);
		await page.close();
		expect(linesRun(await (await reportOf(plain)).generate()).open["src/ask.js"]).toEqual([3, 4, 7, 8, 9, 10, 11, 12]);
	});
});

test("a file that Node runs by itself and the browser in a bundle: what either ran is run", async () => {
	const source = "export function inNode() {\n\treturn 1;\n}\nexport function inPage() {\n\treturn 2;\n}\nexport function never() {\n\treturn 3;\n}\n";
	const bundle = new MagicString(source);
	bundle.prepend("(() => {\n").append("inPage();\n})();\n").replaceAll("export ", "");
	const dir = repo({ "package.json": settings({ code: ["src"], served: { "/": "dist" } }) });
	const url = (path) => pathToFileURL(join(dir, path)).href;
	const map = bundle.generateMap({ source: url("src/a.js"), includeContent: true, hires: "boundary" });
	const entry = (path, text, ran) => ({ url: url(path), source: text, scriptId: "1", functions: [
		{ functionName: "", isBlockCoverage: true, ranges: [{ startOffset: 0, endOffset: text.length, count: 1 }] },
		...[...text.matchAll(/function (\w+)[^]*?\n}/g)].map(({ 0: { length }, 1: functionName, index }) => ({ functionName, isBlockCoverage: true,
			ranges: [{ startOffset: index, endOffset: index + length, count: functionName === ran ? 1 : 0 }] }))
	] });
	const report = await reportOf(dir);
	await report.add([entry("src/a.js", source, "inNode")]);
	await report.add([entry("dist/a.js", `${bundle}//# sourceMappingURL=${map.toUrl()}\n`, "inPage")]);
	expect(linesRun(await report.generate()).open).toEqual({ "src/a.js": [8, 9] });
});

test("TypeScript the page's server transpiles: its map names the source without a folder", async () => {
	const source = "export const a: number = 1;\nfunction never(): number {\n\treturn a;\n}\n";
	const served = new MagicString(source);
	served.replaceAll(": number", "");
	const dir = repo({ "package.json": settings({ code: ["webapp"], served: { "/": "webapp" } }), "webapp/controller/A.controller.ts": source });
	const text = `${served}//# sourceMappingURL=${served.generateMap({ source: "A.controller.ts", includeContent: true, hires: "boundary" }).toUrl()}`;
	const never = text.indexOf("function"), report = await reportOf(dir);
	await report.add([{ url: pathToFileURL(join(dir, "webapp/controller/A.controller.js")).href, source: text, scriptId: "1", functions: [
		{ functionName: "", isBlockCoverage: true, ranges: [{ startOffset: 0, endOffset: text.length, count: 1 }] },
		{ functionName: "never", isBlockCoverage: true, ranges: [{ startOffset: never, endOffset: text.indexOf("}") + 1, count: 0 }] }
	] }]);
	expect(linesRun(await report.generate())).toEqual({ percent: 25, total: 4, open: { "webapp/controller/A.controller.ts": [2, 3, 4] } });
});

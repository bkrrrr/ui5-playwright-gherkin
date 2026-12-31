#!/usr/bin/env node
// ui5-playwright-gherkin record <site or URL> [--out <file.feature>] [--data <webapp>] [--scenario <name>]
//   [--browser <name>]
//
// Opens the app in a browser window and records what you do as steps. Close the window or press
// Ctrl+C to stop; the scenario is printed, and with --out added to that feature file. With --data,
// the OData data the app read goes into the UI5 tooling mock server's files under that webapp folder.
// Early preview: see README "Recording".
//
// ui5-playwright-gherkin coverage [--count] [<command>]
//
// Runs a repo's tests and says which of its code they run: docs/coverage.md

import { existsSync, readFileSync } from "node:fs";
import { appendFile, glob, mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import * as playwright from "@playwright/test";
import { Ui5Page } from "../src/page/Ui5Page.js";
import { Recorder } from "../src/record/Recorder.js";
import { defaultMockPaths, mockFiles } from "ui5-odata-vault/record";

if (process.argv[2] === "coverage") {
	const { coverage } = await import("../src/counting/run.js");
	const [onlyCount, ...rest] = process.argv.slice(3), judge = onlyCount !== "--count";
	const command = judge ? process.argv.slice(3) : rest;
	process.exit(await coverage(process.cwd(), command, { judge }));
}

const USAGE = `Usage: ui5-playwright-gherkin record <site or URL> [options]
       ui5-playwright-gherkin coverage [--count] [<test command>]

  --out <file>        add the recorded scenario to this feature file (created if missing)
  --data <webapp>     also record the OData data the app reads, as files of the UI5 tooling mock
                      server in this webapp folder: localService/<dataSource>/metadata.xml and
                      data/<EntitySet>.json (rows added to files that exist; the state before
                      the recording changed anything)
  --scenario <name>   the scenario's name (default: "Recorded")
  --browser <name>    chromium (default), firefox or webkit

In the browser: click and type as usual, each becomes a step; right-click anything to check it.
Close the browser window or press Ctrl+C to stop.`;

const { values: options, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		out: { type: "string" },
		data: { type: "string" },
		scenario: { type: "string", default: "Recorded" },
		browser: { type: "string", default: "chromium" },
		help: { type: "boolean", short: "h" }
	}
});
const [command, site] = positionals;
if (options.help || command !== "record" || !site) {
	console.log(USAGE);
	process.exit(options.help ? 0 : 1);
}

const browserType = playwright[options.browser];
if (!browserType?.launch) {
	console.error(`Unknown browser "${options.browser}": chromium, firefox or webkit`);
	process.exit(1);
}

async function loadProjectConfig() {
	for (const name of ["playwright.config.js", "playwright.config.mjs", "playwright.config.ts"]) {
		const file = resolve(name);
		if (!existsSync(file)) continue;
		try {
			const loaded = await import(pathToFileURL(file).href);
			const use = loaded?.default?.use ?? {};
			for (const pattern of JSON.parse(process.env.UI5_STEPS || "[]")) {
				for await (const match of glob(pattern)) {
					await import(pathToFileURL(resolve(match)).href).catch(() => {});
				}
			}
			return use;
		} catch {
			return {};
		}
	}
	return {};
}

const use = await loadProjectConfig();
const browser = await browserType.launch({ headless: false, ...use.launchOptions, handleSIGINT: false });
const context = await browser.newContext({
	viewport: null,
	...(use.baseURL ? { baseURL: use.baseURL } : {}),
	...(use.locale ? { locale: use.locale } : {})
});
const page = await context.newPage();
const ui5 = new Ui5Page(page, {
	sites: use.ui5Sites,
	deviceSizes: use.ui5DeviceSizes,
	language: use.ui5Language,
	animationMode: use.ui5AnimationMode,
	users: use.ui5Users,
	baseURL: use.baseURL
});

// Only the last step can still change (clicking into a field, then writing into it, is one step):
// steps before it are printed once; in a terminal the last one is shown, dimmed, until it is final.
const tty = process.stdout.isTTY;
let printed = 0;
let tentative = false;
const recorder = new Recorder(page, {
	ui5,
	onSteps: (steps, { final = false } = {}) => {
		if (tentative) process.stdout.write("\x1b[1A\x1b[2K");
		const upTo = final ? steps.length : steps.length - 1;
		for (const step of steps.slice(printed, upTo)) console.log(`    ${step}`);
		printed = Math.max(printed, upTo);
		tentative = tty && printed < steps.length;
		if (tentative) console.log(`\x1b[2m    ${steps.at(-1)}\x1b[0m`);
	},
	onProblem: (message) => console.error(`  ! ${message}`),
	data: !!options.data
});

console.log(`Recording ${site}. Close the browser window or press Ctrl+C to stop.\n`);
console.log(`  Scenario: ${options.scenario}`);
await recorder.start(site).catch(async (error) => {
	// a window closed while it loads: the load fails first, then the page says that it is closed
	const closed = page.isClosed() || await page.waitForEvent("close", { timeout: 2_000 }).catch(() => null);
	if (!closed) throw error;
});

let stopping = null;
const stop = () => (stopping ??= (async () => {
	const steps = await recorder.stop();
	recorder.onSteps(steps, { final: true });
	const scenario = `  Scenario: ${options.scenario}\n${steps.map((step) => `    ${step}`).join("\n")}\n`;
	if (options.out) {
		if (existsSync(options.out)) await appendFile(options.out, `\n${scenario}`);
		else await writeFile(options.out, `Feature: Recorded\n\n${scenario}`);
		console.log(`\n${steps.length} ${steps.length === 1 ? "step" : "steps"} written to ${options.out}`);
	}
	if (options.data) await writeData(await recorder.data());
	await browser.close().catch(() => {});
	process.exit(0);
})());
page.on("close", stop);
process.on("SIGINT", stop);
if (page.isClosed()) await stop(); // while the app was still loading

/** The recorded data as mock server files under the --data webapp folder. */
async function writeData(data) {
	const read = (path) => (existsSync(path) ? readFileSync(path, "utf8") : null);
	const esm = JSON.parse(read("package.json") ?? "{}").type === "module";
	for (const service of data?.services ?? []) {
		const where = { ...defaultMockPaths(service, options.data), read, esm };
		const { files, sets, metadataDiffers } = mockFiles(service, where);
		for (const [path, content] of Object.entries(files)) {
			await mkdir(dirname(path), { recursive: true });
			await writeFile(path, content);
		}
		const summary = Object.entries(sets).map(([set, s]) => `${set} ${s.added} new, ${s.updated} updated`).join(", ");
		console.log(`Data of ${service.url}: ${summary || "nothing read"}`);
		if (metadataDiffers) console.log("  ! the service's $metadata differed from the metadata.xml there (replaced)");
		for (const late of service.afterChange) {
			console.log(`  ! ${late.set} ${late.key}: ${late.fields.join(", ")} first read after the recording changed it`);
		}
	}
}

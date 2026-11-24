#!/usr/bin/env node
// Generates one smoke feature per sap.m demo kit sample (test/features/samples/*.feature).
//
// Each sample is opened in a browser, its accessibility tree is read and what a user sees
// becomes steps: the title, buttons per page area, links, tabs, inputs, switches, rows,
// disabled controls; then up to three interactions (press a button/link/tab, write into an
// input, press a row, press unnamed controls by position). Every step is checked in the
// page with the package's own locators before it is written, so hidden or zero-size
// elements are left out. Only the package's generic steps are used.
//
//   node scripts/generate-sample-features.js            all samples
//   node scripts/generate-sample-features.js Button Table
//
// The list of samples comes from the OpenUI5 repository at the pinned UI5 version and
// is kept in test/samples.json (delete it to refresh).

import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import * as dom from "../src/dom.js";

const UI5_VERSION = process.env.UI5_VERSION || "1.154.0";
const PORT = 8799;
const root = fileURLToPath(new URL("..", import.meta.url));
const listFile = `${root}test/samples.json`;
const outDir = `${root}test/features/samples/`;
const snapDir = process.env.SNAPSHOT_DIR; // optional: keep the accessibility trees

async function sampleList() {
	if (existsSync(listFile)) {
		return JSON.parse(await readFile(listFile, "utf8")).samples;
	}
	const api = `https://api.github.com/repos/UI5/openui5/contents/src/sap.m/test/sap/m/demokit/sample?ref=${UI5_VERSION}`;
	const dirs = (await (await fetch(api)).json()).filter((e) => e.type === "dir").map((e) => e.name);
	const samples = [];
	for (const name of dirs) {
		const res = await fetch(`https://sdk.openui5.org/${UI5_VERSION}/test-resources/sap/m/demokit/sample/${name}/Component.js`, { method: "HEAD" });
		if (res.ok) {
			samples.push(name);
		}
	}
	await writeFile(listFile, JSON.stringify({ ui5: UI5_VERSION, source: api, samples }, null, "\t") + "\n");
	return samples;
}

// --- reading the accessibility tree ---------------------------------------------

/** Parses Playwright's aria snapshot into nodes { role, name, flags, areas, depth }. */
function parse(snapshot) {
	const nodes = [];
	const stack = [];
	for (const line of snapshot.split("\n")) {
		const m = line.match(/^(\s*)- (\w+)(?: "((?:[^"\\]|\\.)*)")?((?: \[[^\]]+\])*)/);
		if (!m) {
			continue;
		}
		const depth = m[1].length / 2;
		while (stack.length && stack.at(-1).depth >= depth) {
			stack.pop();
		}
		const node = {
			role: m[2], name: m[3]?.replace(/\\"/g, "\""), flags: m[4] || "", depth,
			ancestors: stack.map((s) => s.role)
		};
		nodes.push(node);
		stack.push(node);
	}
	return nodes;
}

const usable = (name) => name && name.length <= 60 && !/["\n\\]|__|\{|\}/.test(name) && /\p{L}/u.test(name);

function areaOf(node) {
	if (node.ancestors.some((r) => r === "dialog" || r === "alertdialog")) {
		return null; // dialogs open at start are rare; leave them out
	}
	if (node.ancestors.includes("banner")) {
		return "page header";
	}
	if (node.ancestors.includes("contentinfo")) {
		return "page footer";
	}
	return "";
}

// Named controls a user sees, as "I should see the <word> ..." (and how many of each).
const WORDS = {
	button: ["button", 3], link: ["link", 1], tab: ["tab", 2], checkbox: ["checkbox", 1], switch: ["switch", 1],
	radio: ["radio", 1], heading: ["title", 1], textbox: ["input", 2], combobox: ["input", 1], searchbox: ["input", 1],
	spinbutton: ["input", 1], slider: ["slider", 1]
};
// pressing these leaves the sample or changes it in ways a smoke test should not
const DONT_PRESS = /back|delete|remove|close|logout|sign out|upload|download|print|share|e-?mail|full ?screen|open sap|homepage/i;
// unnamed controls are used by position: "I press the 1. combobox"; what to do after pressing
const BY_POSITION = [
	["textbox", ["I type \"Test\""]],
	["searchbox", ["I type \"Test\""]],
	["combobox", ["I press \"Escape\" key"]],
	["switch", []],
	["checkbox", []],
	["radio", []],
	["slider", ["I press \"ArrowRight\" key"]]
];

const isDisabled = (el) => el.disabled === true || el.getAttribute("aria-disabled") === "true" ||
	el.getAttribute("aria-readonly") === "true" || el.readOnly === true || /(^|\s)sap\w*(Disabled|Readonly)(\s|$)/.test(el.className);

/** Resolves like the steps do; null when a user would not find it. */
async function resolve(page, area, find) {
	try {
		const root = area ? await dom.area(page, page.locator("body"), area, { timeout: 1500 }) : page.locator("body");
		return await find(root);
	} catch {
		return null;
	}
}

/** Steps for one sample, each checked in the page with the package's own locators. */
async function steps(page, nodes) {
	const counts = new Map();
	const key = (n) => `${WORDS[n.role]?.[0]}:${n.name}`; // a name twice for the same word is ambiguous
	nodes.forEach((n) => counts.set(key(n), (counts.get(key(n)) || 0) + 1));
	const seen = new Map();
	const checks = [];
	const actions = [];
	for (const node of nodes) {
		const [word, max] = WORDS[node.role] || [];
		const area = areaOf(node);
		if (!word || area === null || !usable(node.name) || counts.get(key(node)) > 1 || (seen.get(node.role) || 0) >= max) {
			continue;
		}
		const found = await resolve(page, area, (root) => dom.control(root, word, node.name, { timeout: 1500 }));
		if (!found) {
			continue;
		}
		seen.set(node.role, (seen.get(node.role) || 0) + 1);
		const at = area ? ` at the "${area}"` : "";
		const disabled = await found.evaluate(isDisabled);
		checks.push(disabled
			? `I expect that the ${word} "${node.name}"${at} is "disabled"`
			: `I should see the ${word} "${node.name}"${at}`);
		const external = await found.evaluate((el) => /^https?:/.test(el.getAttribute("href") || ""));
		if (!disabled && !external && ["button", "link", "tab"].includes(node.role) && !DONT_PRESS.test(node.name) &&
			!actions.some((a) => a.kind === node.role)) {
			actions.push({ kind: node.role, steps: [`I press the ${word} "${node.name}"${at}`] });
		}
		if (!disabled && word === "input" && node.role === "textbox" && !actions.some((a) => a.kind === "write")) {
			actions.push({ kind: "write", steps: [`I write into "${node.name}": "Test"`] });
		}
	}
	// a row of a list or table, by its text
	const rows = dom.rows(page.locator("body"));
	const texts = (await rows.evaluateAll((els) => els.slice(0, 5).map((el) => el.innerText))).flatMap((t) => t.split("\n").map((l) => l.trim()));
	const rowText = texts.find(usable);
	if (rowText) {
		checks.push(`I should see a row containing "${rowText}"`);
	}
	if (texts.length) {
		actions.push({ kind: "row", steps: ["I press the 1. row"] });
	}
	// controls without a name, by position
	for (const [role, then] of BY_POSITION) {
		if (actions.some((a) => a.kind === role) || (role === "textbox" && actions.some((a) => a.kind === "write"))) {
			continue;
		}
		const all = page.locator("body").getByRole(role).locator("visible=true");
		const n = await all.count();
		for (let i = 0; i < n; i++) {
			if (!(await all.nth(i).evaluate(isDisabled))) {
				actions.push({ kind: role, steps: [`I press the ${i + 1}. ${role}`, ...then] });
				break;
			}
		}
	}
	return { checks, actions: actions.slice(0, 3) };
}

/**
 * Tries an interaction the way its steps do it. Returns the page errors it causes, so
 * interactions that break the sample itself are not turned into failing tests.
 */
async function tryAction(context, name, action) {
	const page = await context.newPage();
	const errors = [];
	page.on("pageerror", (e) => errors.push(e.message));
	try {
		await page.goto(`http://localhost:${PORT}/sample.html?id=${name}`);
		await dom.waitForUi5(page);
		for (const step of action.steps) {
			let m;
			const body = page.locator("body");
			if ((m = step.match(/^I press the (\w+) "(.+)" at the "(.+)"$/))) {
				await dom.userClick(await dom.control(await dom.area(page, body, m[3]), m[1], m[2]));
			} else if ((m = step.match(/^I press the (\d+)\. (\w+)$/))) {
				await dom.userClick(await dom.nthControl(body, m[2], Number(m[1])));
			} else if ((m = step.match(/^I press the (\w+) "(.+)"$/))) {
				await dom.userClick(await dom.control(body, m[1], m[2]));
			} else if ((m = step.match(/^I write into "(.+)": "(.+)"$/))) {
				const input = await dom.field(body, m[1]);
				await input.fill(m[2]);
				await input.blur();
			} else if ((m = step.match(/^I type "(.+)"$/))) {
				await page.keyboard.type(m[1]);
			} else if ((m = step.match(/^I press "(.+)" key$/))) {
				await page.keyboard.press(m[1]);
			}
		}
		await page.waitForTimeout(500);
	} catch (e) {
		errors.push(`step failed: ${e.message.split("\n")[0]}`);
	} finally {
		await page.close();
	}
	return errors;
}

function feature(name, { checks, actions }) {
	const out = [
		`# Generated by scripts/generate-sample-features.js from what the sample shows. Edit the script, not this file.`,
		`@smoke`,
		`Feature: Sample ${name}`,
		``,
		`\tScenario: ${name} opens and shows its controls`,
		`\t\tGiven I open the site "${name}"`
	];
	checks.forEach((step, i) => out.push(`\t\t${i ? "And" : "Then"} ${step}`));
	out.push(`\t\t${checks.length ? "And" : "Then"} no errors occurred`);
	for (const action of actions) {
		out.push(``, `\tScenario: ${name} reacts to ${action.steps[0].replace(/^I /, "").replace(/"/g, "'")}`, `\t\tGiven I open the site "${name}"`);
		action.steps.forEach((step, i) => out.push(`\t\t${i ? "And" : "When"} ${step}`));
		out.push(`\t\tThen no errors occurred`);
	}
	return out.join("\n") + "\n";
}

// --- main --------------------------------------------------------------------------

const only = process.argv.slice(2);
const samples = only.length ? only : await sampleList();
const server = spawn(process.execPath, [`${root}test/host/server.js`], { env: { ...process.env, PORT: String(PORT) }, stdio: "ignore" });
await new Promise((resolve) => setTimeout(resolve, 500));
await mkdir(outDir, { recursive: true });
if (snapDir) {
	await mkdir(snapDir, { recursive: true });
}

const browser = await chromium.launch();
let next = 0;
const failed = [];
const skipped = [];
const sampleErrors = {};
async function worker() {
	const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
	while (next < samples.length) {
		const name = samples[next++];
		const page = await context.newPage();
		try {
			await page.goto(`http://localhost:${PORT}/sample.html?id=${name}`);
			await page.locator(".sapUiView").first().waitFor({ state: "attached", timeout: 30_000 });
			await page.waitForLoadState("networkidle");
			await page.waitForTimeout(500);
			const snapshot = await page.locator("body").ariaSnapshot();
			if (snapDir) {
				await writeFile(`${snapDir}/${name}.yml`, snapshot);
			}
			const found = await steps(page, parse(snapshot));
			for (const action of [...found.actions]) {
				const errors = await tryAction(context, name, action);
				if (errors.length) {
					found.actions.splice(found.actions.indexOf(action), 1);
					sampleErrors[name] = { ...sampleErrors[name], [action.steps.join(", ")]: errors[0] };
				}
			}
			if (!found.checks.length && !found.actions.length) {
				skipped.push(name); // nothing a user can see by name or press: not worth a feature
				await rm(`${outDir}${name}.feature`, { force: true });
			} else {
				await writeFile(`${outDir}${name}.feature`, feature(name, found));
			}
		} catch (e) {
			failed.push(`${name}: ${e.message.split("\n")[0]}`);
		} finally {
			await page.close();
		}
	}
	await context.close();
}
await Promise.all(Array.from({ length: 8 }, worker));
await browser.close();
server.kill();
if (!only.length) {
	const list = JSON.parse(await readFile(listFile, "utf8"));
	list.skipped = skipped.sort();
	// interactions left out because the sample itself throws or does not react as a user expects
	list.sampleErrors = Object.fromEntries(Object.entries(sampleErrors).sort());
	await writeFile(listFile, JSON.stringify(list, null, "\t") + "\n");
}
console.log(`${samples.length - failed.length - skipped.length} features written to test/features/samples/`);
console.log(`skipped (nothing to interact with): ${skipped.join(", ") || "none"}`);
console.log(`interactions left out: ${JSON.stringify(sampleErrors, null, 1)}`);
if (failed.length) {
	console.log(`failed:\n  ${failed.join("\n  ")}`);
	process.exitCode = 1;
}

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
// is kept in test/samples.json (delete it to refresh). Arguments: "Button" (sap.m) or "sap.f/DynamicPageFreeStyle".

import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { cpus } from "node:os";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import * as dom from "../src/dom.js";
import { stateOf, valueOf } from "../src/states.js";
import { runStep, world } from "./step-runner.js";

const UI5_VERSION = process.env.UI5_VERSION || "1.154.0";
const PORT = 8799;
const WORKERS = Number(process.env.WORKERS || cpus().length);
const root = fileURLToPath(new URL("..", import.meta.url));
const listFile = `${root}test/samples.json`;
const outDir = `${root}test/features/samples/`; // one folder per library
const snapDir = process.env.SNAPSHOT_DIR; // optional: keep the accessibility trees

/** All samples as "<library>/<Sample>", from test/samples.json (refreshed from GitHub when missing). */
async function sampleList() {
	if (!existsSync(listFile)) {
		const libs = {};
		const api = "https://api.github.com/repos/UI5/openui5";
		const src = await (await fetch(`${api}/contents/src?ref=${UI5_VERSION}`)).json();
		await Promise.all(src.filter((e) => e.type === "dir").map(async ({ name: lib }) => {
			const dir = `src/${lib}/test/${lib.replaceAll(".", "/")}/demokit/sample`;
			const entries = await (await fetch(`${api}/contents/${dir}?ref=${UI5_VERSION}`)).json();
			if (!Array.isArray(entries)) {
				return;
			}
			const names = [];
			await Promise.all(entries.filter((e) => e.type === "dir").map(async ({ name }) => {
				const url = `https://sdk.openui5.org/${UI5_VERSION}/test-resources/${lib.replaceAll(".", "/")}/demokit/sample/${name}/manifest.json`;
				if ((await fetch(url, { method: "HEAD" })).ok) {
					names.push(name); // folders without a manifest are shared data or test pages
				}
			}));
			if (names.length) {
				libs[lib] = names.sort((x, y) => x.toLowerCase().localeCompare(y.toLowerCase()));
			}
		}));
		const sorted = Object.fromEntries(Object.entries(libs).sort());
		await writeFile(listFile, JSON.stringify({ ui5: UI5_VERSION, libraries: sorted }, null, "\t") + "\n");
	}
	const { libraries } = JSON.parse(await readFile(listFile, "utf8"));
	return Object.entries(libraries).flatMap(([lib, names]) => names.map((name) => `${lib}/${name}`));
}

// --- reading the accessibility tree ---------------------------------------------

/** Parses Playwright's aria snapshot into nodes { role, name, flags, areas, depth }. */
function parse(snapshot) {
	const nodes = [];
	const stack = [];
	for (const raw of snapshot.split("\n")) {
		// YAML quotes lines that contain ": ", e.g. - 'button "Show (Growing: True)"'
		const line = raw.replace(/^(\s*- )'(.*)'(:?)$/, (_, a, b, c) => a + b.replace(/''/g, "'") + c);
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

// names that change with time or layout make flaky steps: dates and times, "94 more"
// (tokens that do not fit), and the overflow button of a toolbar
const CHANGING = /\d{1,2}:\d{2}|\b(january|february|march|april|may|june|july|august|september|october|november|december)\b|\d+ more$|^(additional options|more)$/i;
const usable = (name) => name && name.length <= 60 && !/["\n\t\\]|__|\{|\}/.test(name) && (/\p{L}/u.test(name) || /^\d{1,3}$/.test(name)) && !CHANGING.test(name);

/** The page area an element is in, asked the way the steps define areas; null inside a dialog. */
async function areaOf(element) {
	return element.evaluate((el, areas) => {
		if (el.closest(".sapMDialog, .sapMPopover, [role=dialog], [role=alertdialog]")) {
			return null; // dialogs open at start are rare; leave them out
		}
		const found = ["page footer", "page header"].find((name) => el.closest(areas[name]));
		return found || "";
	}, dom.AREA_SELECTORS);
}

// Named controls a user sees, as "I should see the <word> ..." (and how many of each).
const WORDS = {
	button: ["button", 3], link: ["link", 1], tab: ["tab", 2], checkbox: ["checkbox", 1], switch: ["switch", 1],
	radio: ["radio", 1], heading: ["title", 1], textbox: ["input", 2], combobox: ["input", 1], searchbox: ["input", 1],
	spinbutton: ["input", 1], slider: ["slider", 1]
};
// pressing these leaves the sample or changes it in ways a smoke test should not
const DONT_PRESS = /back|browse|delete|remove|close|logout|sign out|upload|download|print|share|e-?mail|full ?screen|open sap|homepage/i;
// unnamed controls are used by position ("the 1. combobox"), in this order of interest
const BY_POSITION = ["textbox", "searchbox", "combobox", "switch", "checkbox", "radio", "slider", "tab", "button"];
// what kind of interaction a role gets
const KIND = { checkbox: "toggle", switch: "toggle", radio: "choose", tab: "choose", textbox: "write", searchbox: "write", spinbutton: "write", combobox: "select", slider: "slide" };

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
		if (!word || !usable(node.name) || counts.get(key(node)) > 1 || (seen.get(node.role) || 0) >= max) {
			continue;
		}
		// find it on the page, then say where it is, then check the step finds it there too
		const anywhere = await resolve(page, "", (root) => dom.control(root, word, node.name, { timeout: 1500 }));
		const area = anywhere && await areaOf(anywhere);
		const found = area === null || !anywhere ? null : area
			? await resolve(page, area, (root) => dom.control(root, word, node.name, { timeout: 1500 }))
			: anywhere;
		if (!found) {
			continue;
		}
		seen.set(node.role, (seen.get(node.role) || 0) + 1);
		const at = area ? ` at the "${area}"` : "";
		const disabled = await found.evaluate(isDisabled);
		const readOnly = disabled && await found.evaluate((el) => {
			const input = el.matches("input,textarea") ? el : el.querySelector("input,textarea");
			return !el.disabled && !input?.disabled && (el.getAttribute("aria-readonly") === "true" || !!input?.readOnly);
		});
		checks.push(readOnly
			? `I expect that the ${word} "${node.name}"${at} is "read only"`
			: disabled
				? `I expect that the ${word} "${node.name}"${at} is "disabled"`
				: `I should see the ${word} "${node.name}"${at}`);
		const external = await found.evaluate((el) => /^https?:/.test(el.getAttribute("href") || ""));
		const kind = KIND[node.role] || "press";
		const pressable = !["textbox", "searchbox", "spinbutton"].includes(node.role);
		// a tab that is already selected collapses its tab bar when pressed: press another one
		const selectedTab = node.role === "tab" && node.flags.includes("[selected]");
		if (!disabled && !external && !selectedTab && !(pressable && DONT_PRESS.test(node.name)) && node.role !== "heading" &&
			!actions.some((a) => a.role === node.role)) {
			actions.push({ kind, role: node.role, target: `the ${node.role === "combobox" ? "input" : word} "${node.name}"${at}` });
		}
	}
	// a row of a list or table, by its text
	const rows = dom.rows(page.locator("body"));
	const texts = (await rows.evaluateAll((els) => els.slice(0, 5).map((el) => el.innerText))).flatMap((t) => t.split(/[\n\t]/).map((l) => l.trim()));
	const rowText = texts.find(usable);
	if (rowText) {
		checks.push(`I should see the row "${rowText}"`);
	}
	if (texts.length) {
		actions.push({ kind: "row", role: "row", target: "the 1. row" });
	}
	// controls without a name, by position
	for (const role of BY_POSITION) {
		if (actions.some((a) => a.role === role || (a.kind === "write" && KIND[role] === "write"))) {
			continue;
		}
		const all = page.locator("body").getByRole(role).locator("visible=true");
		const n = await all.count();
		for (let i = 0; i < n; i++) {
			if (!(await all.nth(i).evaluate(isDisabled))) {
				actions.push({ kind: KIND[role] || "press", role, target: `the ${i + 1}. ${role}` });
				break;
			}
		}
	}
	return { checks, actions: actions.slice(0, 4) };
}

/**
 * Keeps the checks that hold in a second, fresh load of the sample too, so states a sample
 * shows only for a moment while loading (an error image before its data arrives) are left out.
 */
async function stableChecks(context, name, checks) {
	const page = await context.newPage();
	try {
		await page.goto(`http://localhost:${PORT}/sample.html?id=${name}`);
		await dom.waitForUi5(page);
		await page.waitForTimeout(1000);
		const kept = [];
		for (const step of checks) {
			const m = step.match(/^I (?:should see|expect that) the (\w+) "(.+?)"(?: at the "(.+?)")?(?: is "(.+)")?$/);
			if (!m) {
				kept.push(step);
				continue;
			}
			const [, word, text, area] = m;
			const found = await resolve(page, area || "", (root) =>
				word === "row" ? dom.firstVisible([dom.rows(root).filter({ hasText: text })], { timeout: 3000 }) : dom.control(root, word, text, { timeout: 3000 }));
			if (found) {
				kept.push(step);
			}
		}
		return kept;
	} finally {
		await page.close();
	}
}

/**
 * Tries an interaction in a fresh page with the package's real steps, watches what it
 * does and returns the steps to write: the action and the outcome a user would expect
 * (a check box flipped, a tab selected, the value arrived, a dialog opened and closes
 * on Escape). Every returned step has passed. Page errors are returned too, so actions
 * that break the sample itself are left out.
 */
async function trial(context, name, action) {
	const page = await context.newPage();
	const errors = [];
	page.on("pageerror", (e) => errors.push(e.message.split("\n")[0]));
	const done = [];
	const run = async (step) => {
		await runStep(ui5, step);
		done.push(step);
	};
	// an outcome counts only if it still holds a moment later: apps validate, reformat,
	// navigate or open dialogs after the action has settled
	const holds = async (step) => {
		try {
			await runStep(ui5, step);
			await page.waitForTimeout(700);
			await dom.waitForSettled(page);
			await runStep(ui5, step);
			done.push(step);
			return true;
		} catch {
			return false;
		}
	};
	const react = async () => {
		await page.waitForTimeout(500); // dialogs, navigation, validation come right after the press settled
		await dom.waitForSettled(page);
	};
	const ui5 = world(page);
	const { target, kind } = action;
	try {
		await page.goto(`http://localhost:${PORT}/sample.html?id=${name}`);
		await dom.waitForUi5(page);
		const ref = parseRef(target);
		const element = async () => (ref.n ? dom.nthControl(page.locator("body"), ref.word, ref.n) : dom.control(ref.area ? await dom.area(page, page.locator("body"), ref.area) : page.locator("body"), ref.word, ref.text));
		const popups = () => page.locator(".sapMDialog:visible, .sapMPopover:visible:not(.sapMSltPicker)").count();
		const popupsBefore = await popups();
		if (kind === "write") {
			await run(`I write "Test" into ${target}`);
			await react();
			await holds(`the value of ${target} is "Test"`);
		} else if (kind === "select") {
			const option = await pickOption(page, await element());
			if (option) {
				await run(`I select "${option}" in ${target}`);
				await react();
				await holds(`the value of ${target} is "${option}"`);
			} else {
				// nothing to choose (an empty or "No data" list): it still opens and closes
				await run(`I press ${target}`);
				await run(`I press "Escape" key`);
			}
		} else if (kind === "slide") {
			await run(`I press ${target}`);
			await run(`I press "ArrowRight" key`);
		} else {
			const before = kind === "toggle" ? await stateOf(await element(), "checked") : null;
			await run(`I press ${target}`);
			await react();
			// a dialog or popover that opened is the outcome first; close it before looking further
			if (await popups() > popupsBefore) {
				const what = await page.locator(".sapMDialog:visible").count() ? "dialog" : "popover";
				if (await holds(`I should see a ${what}`)) {
					await run(`I press "Escape" key`);
					await react();
					if (!(await holds(`I should not see a ${what}`))) {
						return { steps: done.slice(0, -1), errors }; // Escape does not close it: stop at seeing it
					}
				}
			}
			if (kind === "toggle") {
				const on = action.role === "switch";
				await holds(`I expect that ${target} is "${before ? (on ? "off" : "unchecked") : (on ? "on" : "checked")}"`);
			} else if (kind === "choose" || kind === "row") {
				if (await stateOf(await element(), "selected").catch(() => false)) {
					await holds(`I expect that ${target} is "selected"`);
				}
			}
		}
		await page.waitForTimeout(300);
	} catch (e) {
		return { steps: [], errors, failed: e.message.split("\n")[0] };
	} finally {
		await page.close();
	}
	return { steps: done, errors };
}

/** "the checkbox \"X\" at the \"page header\"" / "the 2. row" -> parts. */
function parseRef(target) {
	const m = target.match(/^the (?:(\d+)\. (\w+)|(\w+) "(.+?)")(?: at the "(.+)")?$/);
	return m[1] ? { n: Number(m[1]), word: m[2], area: m[5] } : { word: m[3], text: m[4], area: m[5] };
}

/** Opens a Select/ComboBox, reads an option other than the current value, and closes it again. */
async function pickOption(page, box) {
	const current = await valueOf(box).catch(() => "");
	await dom.userClick(box);
	if (!(await page.locator("[role=listbox]:visible").count())) {
		await box.press("F4").catch(() => {});
	}
	// options may load only when the list opens (lazy loading): wait a little for them
	const options = page.locator(".sapMPopover:visible, .sapMDialog:visible, .sapMSltPicker:visible").last().getByRole("option").locator("visible=true");
	await options.first().waitFor({ timeout: 5_000 }).catch(() => {});
	const names = await options.evaluateAll((els) => els.slice(0, 10).map((el) => el.innerText.replace(/\s+/g, " ").trim()));
	await page.keyboard.press("Escape");
	await dom.waitForSettled(page);
	// "No data" is rendered as an option too, but there is nothing to choose
	return names.find((n) => usable(n) && n !== current && !/^no (data|items|results)/i.test(n) && names.filter((m) => m === n).length === 1);
}

function feature(name, { checks, actions }) {
	const out = [
		`# Generated by scripts/generate-sample-features.js from what the sample shows. Edit the script, not this file.`,
		`@smoke`,
		`Feature: Sample ${name}`
	];
	const scenario = (title, thens, whens = []) => {
		out.push(``, `\tScenario: ${title}`, `\t\tGiven I open the site "${name}"`);
		const lines = [...thens.map((s) => ["Then", s]), ...whens];
		lines.forEach(([k, s], i) => out.push(`\t\t${i && lines[i - 1][0] === k ? "And" : k} ${s}`));
		out.push(`\t\t${lines.length && lines.at(-1)[0] === "Then" ? "And" : "Then"} no errors occurred`);
	};
	// steps of an action: the action is When, what is checked after it is Then
	const lines = (steps) => steps.map((s) => [/^(I press|I write|I select|I hover)/.test(s) ? "When" : "Then", s]);
	const [first, ...rest] = actions;
	scenario(`${name} shows its controls${first ? " and reacts" : ""}`, checks, first ? lines(first.steps) : []);
	for (const action of rest) {
		scenario(`${name}: ${action.steps[0].replace(/^I /, "").replace(/"/g, "'")}`, [], lines(action.steps));
	}
	return out.join("\n") + "\n";
}

/**
 * Samples of UI5's own test tools (OPA, QUnit, test recorder, support assistant, gherkin)
 * are another testing approach, not apps: they are skipped.
 */
const TEST_TOOL_NAME = /^opa|qunit|testrecorder|supportassistant|gherkin/i;
const TEST_TOOL_FILE = /\.qunit\.|(^|\/)opa|journeys?\/|(^|\/)test\/|testsuite|gherkin|\.feature$/i;

async function isTestPage(name) {
	const [lib, id] = name.split("/");
	if (TEST_TOOL_NAME.test(id)) {
		return true;
	}
	const folder = `http://localhost:${PORT}/test-resources/${lib.replaceAll(".", "/")}/demokit/sample/${id}/`;
	const manifest = await (await fetch(folder + "manifest.json")).json().catch(() => ({}));
	const sample = manifest["sap.ui5"]?.config?.sample || {};
	return TEST_TOOL_FILE.test(sample.iframe || "") || (sample.files || []).some((f) => TEST_TOOL_FILE.test(f));
}

// --- main --------------------------------------------------------------------------

const only = process.argv.slice(2);
const samples = only.length ? only.map((s) => (s.includes("/") ? s : `sap.m/${s}`)) : await sampleList();
const server = spawn(process.execPath, [`${root}test/host/server.js`], { env: { ...process.env, PORT: String(PORT) }, stdio: "ignore" });
await new Promise((resolve) => setTimeout(resolve, 500));
await mkdir(outDir, { recursive: true });
for (const lib of new Set(samples.map((s) => s.split("/")[0]))) {
	await mkdir(outDir + lib, { recursive: true });
}
if (snapDir) {
	await mkdir(snapDir, { recursive: true });
}

const browser = await chromium.launch();
let next = 0;
const failed = [];
const skipped = [];
const sampleErrors = {};
const notLoading = {};
async function worker() {
	const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
	while (next < samples.length) {
		const name = samples[next++];
		const page = await context.newPage();
		const loadErrors = [];
		try {
			if (await isTestPage(name)) {
				skipped.push(name); // an OPA/QUnit test page: nothing for a user
				await rm(`${outDir}${name}.feature`, { force: true });
				continue;
			}
			page.on("pageerror", (err) => loadErrors.push(err.message.split("\n")[0]));
			page.on("console", (msg) => msg.type() === "error" && /failed|error/i.test(msg.text()) && loadErrors.push(msg.text().replace(/^\S+ \S+ /, "").split("\n")[0]));
			// under load a sample can miss the first timeout: give it a second chance before calling it broken
			await page.goto(`http://localhost:${PORT}/sample.html?id=${name}`);
			await page.locator(".sapUiView").first().waitFor({ state: "attached", timeout: 30_000 })
				.catch(() => page.reload());
			await page.locator(".sapUiView").first().waitFor({ state: "attached", timeout: 30_000 });
			await page.waitForLoadState("networkidle");
			await page.waitForTimeout(500);
			const snapshot = await page.locator("body").ariaSnapshot();
			if (snapDir) {
				await writeFile(`${snapDir}/${name.replace("/", "__")}.yml`, snapshot);
			}
			const found = await steps(page, parse(snapshot));
			found.checks = await stableChecks(context, name, found.checks);
			const tried = [];
			for (const action of found.actions) {
				const result = await trial(context, name, action);
				if (result.errors.length) {
					// the sample itself throws when used like this: leave it out, note it
					sampleErrors[name] = { ...sampleErrors[name], [`${action.kind} ${action.target}`]: result.errors[0] };
				} else if (result.steps.length) {
					tried.push({ ...action, steps: result.steps });
				}
			}
			found.actions = tried.slice(0, 3);
			if (!found.checks.length && !found.actions.length) {
				skipped.push(name); // nothing a user can see by name or press: not worth a feature
				await rm(`${outDir}${name}.feature`, { force: true });
			} else {
				await writeFile(`${outDir}${name}.feature`, feature(name, found));
			}
		} catch (e) {
			failed.push(name);
			notLoading[name] = /UI5 is not busy/.test(e.message)
				? "stays busy: its busy indicator never ends"
				: loadErrors.filter((m) => !/preload|status of 404/i.test(m)).find((m) => /ModuleError|failed to load|resolve/i.test(m)) ||
					loadErrors[0] || e.message.split("\n")[0]; // samples have no Component-preload.js: not the cause
			await rm(`${outDir}${name}.feature`, { force: true });
		} finally {
			await page.close();
		}
	}
	await context.close();
}
await Promise.all(Array.from({ length: WORKERS }, worker));
await browser.close();
server.kill();
// test/samples.json: a full run replaces the lists, a run on some samples updates their entries
{
	const list = JSON.parse(await readFile(listFile, "utf8"));
	const done = new Set(samples);
	const keep = (entries) => (only.length ? Object.fromEntries(Object.entries(entries || {}).filter(([k]) => !done.has(k))) : {});
	const keepList = (names) => (only.length ? (names || []).filter((n) => !done.has(n)) : []);
	list.skipped = [...keepList(list.skipped), ...skipped].sort();
	// interactions left out because the sample itself throws when used
	list.sampleErrors = Object.fromEntries(Object.entries({ ...keep(list.sampleErrors), ...sampleErrors }).sort());
	// samples that do not load at this UI5 version (broken in the SDK itself), with the first error
	list.notLoading = Object.fromEntries(Object.entries({ ...keep(list.notLoading), ...notLoading }).sort());
	await writeFile(listFile, JSON.stringify(list, null, "\t") + "\n");
}
console.log(`${samples.length - failed.length - skipped.length} features written to test/features/samples/`);
console.log(`skipped (nothing to interact with): ${skipped.join(", ") || "none"}`);
console.log(`interactions left out: ${JSON.stringify(sampleErrors, null, 1)}`);
if (failed.length) {
	console.log(`not loading:\n  ${failed.map((n) => `${n}: ${notLoading[n]}`).join("\n  ")}`);
}

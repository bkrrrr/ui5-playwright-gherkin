// The API for own steps (src/api.js, docs/api.md): this package's steps are made of it only, and it
// does what docs/api.md shows.
import { expect, test } from "@playwright/test";
import { readdir, readFile } from "node:fs/promises";
import * as api from "../../src/api.js";
import { Waiting } from "../../src/page/Waiting.js";

const { Ui5Page, KindWithText, KindAtPosition, AnyWithText, AnyOfKind } = api;
const { AtArea, InRowAt, InRowContaining, InScope } = api;

async function open(page, url) {
	await page.goto(url);
	await new Waiting(page).untilReady();
	return new Ui5Page(page);
}

test("the predefined steps use only the public API", async () => {
	const dir = new URL("../../src/steps/", import.meta.url);
	for (const file of ["given.js", "when.js", "then.js"]) {
		const source = await readFile(new URL(file, dir), "utf8");
		const imports = [...source.matchAll(/^import .* from "([^"]+)";$/gm)].map((m) => m[1]);
		expect(imports.filter((from) => !["../api.js", "#expect"].includes(from)), file).toEqual([]);
	}
});

test("every constant of src/vocabulary is exported by the API", async () => {
	const dir = new URL("../../src/vocabulary/", import.meta.url);
	for (const file of (await readdir(dir)).filter((f) => f !== "index.js")) {
		const source = await readFile(new URL(file, dir), "utf8");
		for (const [, name] of source.matchAll(/^export (?:const|class) (\w+)/gm)) {
			expect(api[name], `${name} of ${file}`).toBeDefined();
		}
	}
});

test("locate reads every target and location the way the steps write them", () => {
	const ui5 = new Ui5Page(/** @type {any} */ ({ on() {} }));
	const cases = [
		['the button "Save"', KindWithText, InScope],
		['the button "Save" at the "page footer"', KindWithText, AtArea],
		["the 2. row", KindAtPosition, InScope],
		['the 1. input in the row "HT-1000"', KindAtPosition, InRowContaining],
		['"Email" in the 3. row', AnyWithText, InRowAt],
		["a dialog", AnyOfKind, InScope]
	];
	for (const [text, Target, Location] of cases) {
		const reference = ui5.locate(text);
		expect(reference.target, text).toBeInstanceOf(Target);
		expect(reference.location, text).toBeInstanceOf(Location);
		expect(String(reference)).toBe(text);
	}
	expect(() => ui5.locate("Save")).toThrow(/is not a target/);
});

test("find methods, state and value on a sample", async ({ page }) => {
	const ui5 = await open(page, "sample.html?id=Button");
	const accept = await ui5.findControl("button", "Accept", { strict: true });
	await expect(accept).toBeVisible();
	expect(await ui5.stateOf(accept).is("enabled")).toBe(true);
	await expect(await ui5.locate('the button "Accept"').find({ strict: true })).toBeVisible();
	expect(await ui5.locate('the button "Nothing like it"').isVisible()).toBe(false);
	expect(await ui5.count("button")).toBeGreaterThan(2);
	await expect(await ui5.findNth("button", 1)).toBeVisible();
});

test("findField and valueOf", async ({ page }) => {
	const ui5 = await open(page, "sample.html?id=InputAssisted");
	const field = await ui5.findNth("input", 1);
	await ui5.write(field, "Note");
	expect(await ui5.valueOf(field)).toBe("Note");
});

test("extend normalizes kind and area keys", () => {
	try {
		api.extend({
			kinds: { "My-Card": ["article"] },
			areas: { "Side Panel": ".mySidePanel" },
			popupAreas: { "Quick Drawer": ".myDrawer" }
		});
		expect(api.Kind.of("My-Card").roles).toEqual(["article"]);
		expect(api.Kind.of("mycard").roles).toEqual(["article"]);
		expect(api.PAGE_AREAS["side panel"]).toBe(".mySidePanel");
		expect(api.POPUP_AREAS["quick drawer"]).toBe(".myDrawer");
	} finally {
		delete api.KIND_ROLES.mycard;
		delete api.PAGE_AREAS["side panel"];
		delete api.POPUP_AREAS["quick drawer"];
	}
});

test("extend({ busy }): steps wait until the extension's check is over", async ({ page }) => {
	api.extend({ busy: [() => globalThis.document.documentElement.hasAttribute("data-app-starting")] });
	const ui5 = await open(page, "sample.html?id=Button");
	await page.evaluate(() => {
		const root = globalThis.document.documentElement;
		root.setAttribute("data-app-starting", "");
		setTimeout(() => root.removeAttribute("data-app-starting"), 700);
	});
	const before = ui5.appTime;
	await ui5.waiting.untilNotBusy();
	expect(await page.locator("html").getAttribute("data-app-starting")).toBeNull();
	expect(ui5.appTime - before, "the time counts as the app's").toBeGreaterThan(300);
});

// The browser side (api.js, runner.js: the steps a browser driver runs, Abnamo's core bundles them): no module it
// imports, with the `browser` condition, may need Playwright or Node. A browser bundle with them fails to load
// ("Failed to resolve module specifier \"fs\"").
test("the API and the runner import nothing of Playwright or Node in a browser", async () => {
	const { dirname, resolve } = await import("node:path");
	const root = resolve(import.meta.dirname, "../..");
	const imports = JSON.parse(await readFile(resolve(root, "package.json"), "utf8")).imports;
	const seen = new Set(), packages = new Map();
	const visit = async (file) => {
		if (seen.has(file)) return;
		seen.add(file);
		const source = await readFile(file, "utf8");
		for (const [, specifier] of source.matchAll(/^\s*(?:import|export)\s[^;]*?from\s*"([^"]+)"|^\s*import\s*"([^"]+)"/gm)) {
			if (!specifier) continue;
			if (specifier.startsWith(".")) await visit(resolve(dirname(file), specifier));
			else if (specifier.startsWith("#")) await visit(resolve(root, imports[specifier].browser ?? imports[specifier].default));
			else packages.set(specifier, file.slice(root.length + 1));
		}
	};
	await visit(resolve(root, "src/api.js"));
	await visit(resolve(root, "src/runner.js"));
	const nodeOnly = [...packages].filter(([name]) => /^(node:|fs$|path$|@playwright\/test$|playwright(-core|-bdd)?($|\/))/.test(name));
	expect(nodeOnly.map(([name, file]) => `${name} (${file})`)).toEqual([]);
});

// Abnamo's runner runs the steps in Node, not in Playwright Test: a step's nested step (a data table's) runs there
// as part of the step, where test.step() would throw "test.step() can only be called from a test"
test("a nested step outside a Playwright test runs its body", async () => {
	const { execFileSync } = await import("node:child_process");
	const { resolve } = await import("node:path");
	const step = resolve(import.meta.dirname, "../../src/step/playwright.js");
	const out = execFileSync(process.execPath, ["--input-type=module", "-e",
		`const { nestedStep } = await import(${JSON.stringify(step)}); console.log(await nestedStep("table", async () => "ran"));`],
		{ env: { ...process.env, TEST_WORKER_INDEX: "", TEST_PARALLEL_INDEX: "" } }).toString().trim();
	expect(out).toBe("ran");
});

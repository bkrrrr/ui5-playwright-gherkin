// The recorder: steps from interactions (pure rules), and naming elements the way the steps
// do, checked by replaying the name with the steps' own resolver.
import { expect, test } from "./test.js";
import { extend, PAGE_AREAS, POPUP_AREAS } from "../../src/api.js";
import { Ui5Page } from "../../src/page/Ui5Page.js";
import { Waiting } from "../../src/page/Waiting.js";
import { describe, quote, Recorder, toSteps } from "../../src/record/index.js";
import { runStep } from "../../scripts/step-runner.js";

async function open(page, url) {
	await page.goto(url);
	await new Waiting(page).untilReady();
	return new Ui5Page(page);
}

test.describe("steps from interactions", () => {
	test("keywords, And, quotes", () => {
		expect(toSteps([
			{ kind: "open", site: "Products" },
			{ kind: "press", target: "the button \"Add\"", role: "button" },
			{ kind: "press", target: "the button \"Save\" at the \"dialog\"", role: "button" },
			{ kind: "check", step: "Then I should see the text \"Product \\\"Tablet\\\" added\"" },
			{ kind: "check", step: "Then I should not see a dialog" }
		])).toEqual([
			"Given I open the site \"Products\"",
			"When I press the button \"Add\"",
			"And I press the button \"Save\" at the \"dialog\"",
			"Then I should see the text \"Product \\\"Tablet\\\" added\"",
			"And I should not see a dialog"
		]);
		expect(quote("say \"hi\" \\ bye")).toBe("\"say \\\"hi\\\" \\\\ bye\"");
	});

	test("a click into a field before writing, and rewriting it, leave one step", () => {
		expect(toSteps([
			{ kind: "press", target: "the input \"Name\"", role: "textbox", field: "\"Name\"" },
			{ kind: "write", field: "\"Name\"", value: "Tab" },
			{ kind: "write", field: "\"Name\"", value: "Tablet" },
			{ kind: "key", key: "Enter" }
		])).toEqual([
			"When I write \"Tablet\" into \"Name\"",
			"And I press \"Enter\" key"
		]);
	});

	test("opening a select box and picking an option is one select step", () => {
		expect(toSteps([
			{ kind: "press", target: "the select \"Category\"", role: "combobox", field: "\"Category\" at the \"dialog\"" },
			{ kind: "press", target: "the option \"Tablets\"", role: "option", text: "Tablets" }
		])).toEqual(["When I select \"Tablets\" in \"Category\" at the \"dialog\""]);
	});
});

test.describe("naming elements", () => {
	test("in a table with highlights and checkboxes, and in a dialog", async ({ page }) => {
		const ui5 = await open(page, "fixtures/products.html");
		const named = async (locator, options) => (await describe(ui5, locator, options)).text;

		expect(await named(page.getByRole("button", { name: "Add" }))).toBe("the button \"Add\"");
		expect(await named(page.getByRole("row").filter({ hasText: "Monitor" }))).toBe("the row \"Monitor\"");
		// a control inside a row, without a name of its own that is unique: by the row
		const checkbox = page.getByRole("row").filter({ hasText: "Monitor" }).getByRole("checkbox");
		expect(await named(checkbox)).toMatch(/in the row "Monitor"$/);

		await ui5.press(page.getByRole("button", { name: "Add" }));
		// a press waits until a dialog it opens has opened (UI5 blocks keys and moves the focus until then)
		expect(await page.locator(".sapUiPopupInitial:visible").count()).toBe(0);
		// in a dialog: said, so a replayed step waits for the dialog to open
		expect(await named(page.getByRole("button", { name: "Save" }))).toBe("the button \"Save\" at the \"dialog\"");
		// for writing: an input by its label
		expect(await named(page.getByRole("textbox", { name: "Name" }), { input: true })).toBe("\"Name\" at the \"dialog\"");
		expect(await named(page.getByRole("combobox", { name: "Category" }), { input: true })).toBe("\"Category\" at the \"dialog\"");
		// what no step can name is given up on quickly: the recorder holds the user's clicks meanwhile
		const started = Date.now();
		await page.locator("body").evaluate((body) => body.insertAdjacentHTML("beforeend",
			"<span id=decor aria-hidden=true style='display:inline-block;width:20px;height:20px'></span>"));
		await expect(describe(ui5, page.locator("#decor"))).rejects.toThrow(/no step finds/);
		expect(Date.now() - started).toBeLessThan(3_000);
	});

	test("uses extended areas and popupAreas when naming elements", async ({ page }) => {
		try {
			extend({ areas: { "Side Panel": ".mySidePanel" }, popupAreas: { "Quick Drawer": ".myDrawer" } });
			await page.setContent(`
				<div class="mySidePanel"><button>Save</button></div>
				<div class="myDrawer"><button>Save</button></div>
			`);
			const ui5 = new Ui5Page(page);
			expect((await describe(ui5, page.locator(".mySidePanel button"))).text)
				.toBe('the button "Save" at the "side panel"');
			expect((await describe(ui5, page.locator(".myDrawer button"))).text)
				.toBe('the button "Save" at the "quick drawer"');
		} finally {
			delete PAGE_AREAS["side panel"];
			delete POPUP_AREAS["quick drawer"];
		}
	});

	test("a name with soft hyphens (a launchpad tile's title) is named without them", async ({ page }) => {
		await page.setContent(`<a href="#travel-process" role="link"><span>Man&shy;age Trav&shy;els</span></a>`);
		const named = await describe(new Ui5Page(page), page.locator("a"));
		expect(named.text).toBe('the link "Manage Travels"');
	});
});

// A dialog that opens after the press is done (a backend call, a fragment loaded on first use):
// the press cannot wait for it, the next step's location does. `at the "dialog"` takes a dialog only
// when it has opened: while UI5 opens it, keys in it are blocked and the focus moves into it after.
test("a step at the dialog waits until a late dialog has opened", async ({ page }) => {
	const ui5 = await open(page, "fixtures/products.html");
	await ui5.press(page.getByRole("button", { name: "Open later" }));
	expect(await page.locator(".sapMDialog:visible").count()).toBe(0); // the press did not wait for it
	const dialog = await ui5.findArea("dialog");
	expect(await dialog.evaluate((el) => el.classList.contains("sapUiPopupInitial"))).toBe(false);
	await runStep(ui5, "I write \"Tablet\" into \"Name\" at the \"dialog\"");
	await runStep(ui5, "I press the button \"Save\" at the \"dialog\"");
	await runStep(ui5, "I should not see a dialog");
	await runStep(ui5, "I should see the row \"Tablet\"");
});

// Clicked while the late dialog is still opening: named once it has opened, so with its place.
test("recording a click into a dialog that is still opening", async ({ page }) => {
	test.setTimeout(60_000);
	const sites = { Products: "fixtures/products.html" };
	const recorder = new Recorder(page, { ui5: new Ui5Page(page, { sites }) });
	await recorder.start("Products");
	await page.getByRole("button", { name: "Open later" }).click();
	await recorder.idle();
	await page.locator(".sapMDialog").waitFor(); // there, and most likely still opening
	await page.getByRole("button", { name: "Save" }).click({ force: true }); // as soon as it is there, like a user
	const steps = await recorder.stop();
	expect(steps.at(-1)).toBe("And I press the button \"Save\" at the \"dialog\"");

	const replay = new Ui5Page(await page.context().newPage(), { sites });
	for (const step of steps) await runStep(replay, step.replace(/^\S+ /, ""));
	await expect(replay.page.getByRole("dialog")).toBeHidden();
});

// The recorder in a real browser page (what the CLI does): Playwright's input is trusted, like
// a user's, so it is held back, named and done by the recorder.
test("recording in a browser page, and the recording replays", async ({ page }) => {
	test.setTimeout(120_000);
	const ui5 = new Ui5Page(page, { sites: { Products: "fixtures/products.html" } });
	const problems = [];
	const recorder = new Recorder(page, { ui5, onProblem: (message) => problems.push(message) });
	await recorder.start("Products");

	await page.getByRole("button", { name: "Add" }).click();
	await recorder.idle();
	// fill, not single keys: UI5 selects a field's text shortly after focusing it (see the homepage test)
	await page.getByRole("textbox", { name: "Name" }).click();
	await page.getByRole("textbox", { name: "Name" }).fill("Tablet");
	await page.getByRole("dialog").locator(".sapMSltLabel").click(); // what a user clicks: the Select's visible text
	await recorder.idle();
	await page.getByRole("option", { name: "Tablets" }).click();
	await recorder.idle();
	await page.getByRole("button", { name: "Save" }).click();
	await recorder.idle();
	await page.getByRole("row").filter({ hasText: "Tablet" }).getByText("New").click({ button: "right" });
	await page.getByRole("menuitem", { name: /^I should see/ }).first().click();
	const steps = await recorder.stop();

	expect(problems).toEqual([]);
	expect(steps).toEqual([
		"Given I open the site \"Products\"",
		"When I press the button \"Add\"",
		"And I write \"Tablet\" into \"Name\" at the \"dialog\"",
		"And I select \"Tablets\" in \"Category\" at the \"dialog\"",
		"And I press the button \"Save\" at the \"dialog\"",
		"Then I should see the cell \"New\""
	]);
	// the clicks were done: the product is there
	await expect(page.getByRole("row").filter({ hasText: "Tablets" })).toHaveCount(1);

	// and the recording replays, with the steps' own code, on a fresh page
	const replay = new Ui5Page(await page.context().newPage(), { sites: { Products: "fixtures/products.html" } });
	for (const step of steps) await runStep(replay, step.replace(/^\S+ /, ""));
	await expect(replay.page.getByRole("row").filter({ hasText: "Tablets" })).toHaveCount(1);
});

// Another app: "Add" navigates to a sub-page instead of opening a dialog (UI5 slides it in).
test("recording across a navigation to a sub-page, and the recording replays", async ({ page }) => {
	test.setTimeout(120_000);
	const sites = { Products: "fixtures/products-nav.html" };
	const problems = [];
	const onProblem = (message) => problems.push(message);
	const recorder = new Recorder(page, { ui5: new Ui5Page(page, { sites }), onProblem });
	await recorder.start("Products");

	await page.getByRole("button", { name: "Add" }).click();
	await recorder.idle();
	await page.getByRole("textbox", { name: "Name" }).click();
	await page.getByRole("textbox", { name: "Name" }).fill("Tablet");
	await page.locator(".sapMSltLabel:visible").click();
	await recorder.idle();
	await page.getByRole("option", { name: "Tablets" }).click();
	await recorder.idle();
	await page.getByRole("button", { name: "Save" }).click();
	await recorder.idle();
	const steps = await recorder.stop();

	expect(problems).toEqual([]);
	expect(steps).toEqual([
		"Given I open the site \"Products\"",
		"When I press the button \"Add\"",
		"And I write \"Tablet\" into \"Name\"",
		"And I select \"Tablets\" in \"Category\"",
		"And I press the button \"Save\""
	]);
	await expect(page.getByRole("row").filter({ hasText: "Tablets" })).toHaveCount(1);

	const replay = new Ui5Page(await page.context().newPage(), { sites });
	for (const step of steps) await runStep(replay, step.replace(/^\S+ /, ""));
	await expect(replay.page.getByRole("row").filter({ hasText: "Tablets" })).toHaveCount(1);
});

// A link that loads another page: the recorder goes on there (it is injected into every page).
test("recording goes on after a link loads another page", async ({ page }) => {
	test.setTimeout(120_000);
	const recorder = new Recorder(page, { ui5: new Ui5Page(page, { sites: { Products: "fixtures/products-nav.html" } }) });
	await recorder.start("Products");
	await page.getByRole("link", { name: "Dialog version" }).click();
	await recorder.idle();
	await expect(page).toHaveURL(/fixtures\/products\.html/);
	await page.getByRole("button", { name: "Add" }).click();
	await recorder.idle();
	await expect(page.getByRole("dialog")).toBeVisible();
	expect(await recorder.stop()).toEqual([
		"Given I open the site \"Products\"",
		"When I press the link \"Dialog version\"",
		"And I press the button \"Add\""
	]);
});

// Every visible control of a sample gets a name that finds exactly it again. Controls that need
// a position (no unique name anywhere) are listed: they are hard to name for a test writer too.
const SAMPLES = ["Button", "TableViewSettingsDialog", "ListItemTypes", "InputAssisted", "Table", "TableMultiSelectMode",
	"sap.f/DynamicPageFreeStyle", "IconTabBarMulti"];
const CONTROLS = "button, [role=button], a[href], [role=link], [role=tab], [role=checkbox], [role=switch], " +
	"[role=textbox], input[type=text], [role=combobox], [role=searchbox], [role=row]";

for (const id of SAMPLES) {
	test(`round trip: ${id}`, async ({ page }, info) => {
		test.setTimeout(240_000);
		const ui5 = await open(page, `sample.html?id=${encodeURIComponent(id)}`);
		const controls = page.locator(CONTROLS).locator("visible=true");
		const count = Math.min(await controls.count(), 60);
		const failed = [];
		const byPosition = [];
		let named = 0;
		for (let i = 0; i < count; i++) {
			const control = controls.nth(i);
			if (await control.evaluate((el) => !!el.closest("[aria-hidden=true]") || !!el.closest("tr")?.querySelector("th"))) continue;
			try {
				const result = await describe(ui5, control);
				named++;
				if (result.byPosition) byPosition.push(result.text);
			} catch (error) {
				failed.push(`${await control.evaluate((el) => el.outerHTML.slice(0, 120))}: ${error.message}`);
			}
		}
		info.annotations.push({ type: "named", description: `${named} controls, ${byPosition.length} by position: ${byPosition.join("; ")}` });
		expect(failed, failed.join("\n")).toEqual([]);
		expect(named).toBeGreaterThan(0);
	});
}

// The desktop app's live view stays open after recording: clicks must be the user's again.
test("after stop the page is the user's again, also after a navigation; restart records anew", async ({ page }) => {
	test.setTimeout(120_000);
	const ui5 = new Ui5Page(page, { sites: { Products: "fixtures/products.html", Nav: "fixtures/products-nav.html" } });
	const recorder = new Recorder(page, { ui5 });
	await recorder.start("Products");
	await page.getByRole("button", { name: "Add" }).click();
	await recorder.idle();
	expect(await recorder.stop()).toEqual(["Given I open the site \"Products\"", "When I press the button \"Add\""]);

	// stopped: a native click works and nothing is recorded
	await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await page.goto("fixtures/products-nav.html");
	await ui5.waiting.untilReady();
	await page.getByRole("button", { name: "Add" }).click();
	await expect(page.getByText("New product")).toBeVisible();
	expect(recorder.steps()).toEqual(["Given I open the site \"Products\"", "When I press the button \"Add\""]);

	// restart: a new recording in the same page
	await recorder.restart("Products");
	await page.getByRole("button", { name: "Add" }).click();
	await recorder.idle();
	expect(await recorder.stop()).toEqual(["Given I open the site \"Products\"", "When I press the button \"Add\""]);
});

test("a click before the app is ready comes after the step that opens the site", async ({ page }) => {
	const ui5 = new Ui5Page(page, { sites: { Products: "fixtures/products.html" } });
	const recorder = new Recorder(page, { ui5 });
	const untilReady = ui5.waiting.untilReady.bind(ui5.waiting);
	ui5.waiting.untilReady = async () => { // the site is not called ready before the user has clicked
		ui5.waiting.untilReady = untilReady;
		await page.getByRole("button", { name: "Add" }).click();
		await recorder.idle();
	};
	await recorder.start("Products");
	expect(await recorder.stop()).toEqual(["Given I open the site \"Products\"", "When I press the button \"Add\""]);
});

test("recording starts on a page that already shows the app (only the #hash changes)", async ({ page }) => {
	test.setTimeout(120_000);
	const ui5 = new Ui5Page(page, { sites: { Products: "fixtures/products.html#start" } });
	await page.goto("fixtures/products.html#elsewhere");
	await ui5.waiting.untilReady();
	const recorder = new Recorder(page, { ui5 });
	await recorder.start("Products");
	await page.getByRole("button", { name: "Add" }).click();
	await recorder.idle();
	expect(await recorder.stop()).toEqual(["Given I open the site \"Products\"", "When I press the button \"Add\""]);
});

test("recording keys and checks: Enter in a field, a field's value and state, Escape closes the menu", async ({ page }) => {
	const recorder = new Recorder(page, { ui5: new Ui5Page(page, { sites: { Products: "fixtures/products.html" } }) });
	await recorder.start("Products");
	await page.getByRole("button", { name: "Add" }).click();
	await recorder.idle();
	const name = page.getByRole("textbox", { name: "Name" });
	await name.click();
	await name.fill("Tablet");
	await name.press("Enter");
	await recorder.idle();

	const checks = page.getByRole("menuitem");
	await name.click({ button: "right" });
	await expect(checks.first()).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(checks).toHaveCount(0);
	await expect(page.getByRole("dialog"), "Escape closed the menu only").toBeVisible();

	await name.fill("Tablet 2");
	await name.click({ button: "right" }); // written into and checked at once
	await checks.filter({ hasText: "the value of" }).click();
	expect((await recorder.stop()).slice(2)).toEqual([
		"And I write \"Tablet\" into \"Name\" at the \"dialog\"",
		"And I press \"Enter\" key",
		"And I write \"Tablet 2\" into \"Name\" at the \"dialog\"",
		"Then the value of \"Name\" at the \"dialog\" is \"Tablet 2\""
	]);
});

test("what no step can name is not recorded, and the recorder says so", async ({ page }) => {
	const problems = [];
	const recorder = new Recorder(page, {
		ui5: new Ui5Page(page, { sites: { Products: "fixtures/products.html" } }), onProblem: (message) => problems.push(message)
	});
	await recorder.start("Products");
	await page.locator("body").evaluate((body) => body.insertAdjacentHTML("beforeend",
		`<div aria-hidden="true" style="position:fixed;z-index:9;bottom:0;left:0;background:white">
			<span id="decor" style="display:inline-block;width:20px;height:20px"></span><input id="unnamed"></div>`));
	await page.locator("#decor").click();
	await recorder.idle();
	await page.locator("#decor").click({ button: "right" });
	await recorder.idle();
	await page.locator("#unnamed").fill("lost");
	await page.locator("#unnamed").blur();
	await recorder.idle();
	expect(await recorder.stop()).toEqual(["Given I open the site \"Products\""]);
	expect(problems).toEqual([
		"no step can name this element, so the click was not recorded",
		"no step can name this element, so there is nothing to check",
		"no step can name the field with \"lost\", so it was not recorded"
	]);
});

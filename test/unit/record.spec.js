// The recorder: steps from interactions (pure rules), and naming elements the way the steps
// do, checked by replaying the name with the steps' own resolver.
import { expect, test } from "@playwright/test";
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
		// in a dialog: said, so a replayed step waits for the dialog to open
		expect(await named(page.getByRole("button", { name: "Save" }))).toBe("the button \"Save\" at the \"dialog\"");
		// for writing: an input by its label
		expect(await named(page.getByRole("textbox", { name: "Name" }), { input: true })).toBe("\"Name\" at the \"dialog\"");
		expect(await named(page.getByRole("combobox", { name: "Category" }), { input: true })).toBe("\"Category\" at the \"dialog\"");
	});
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

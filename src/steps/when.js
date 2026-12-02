// Steps that act: <verb> <target><location>. Actions never guess: when several elements match
// equally well, they fail and say how to pick one (strict).
//
// Made only of the public API (../api.js), as your own steps would be: see docs/api.md.

import { defineSentence } from "../api.js";

/**
 * An input's value or a field's text; fails when empty.
 * @param {import("../api.js").Ui5Page} ui5
 * @param {import("../api.js").TargetReference} target
 * @param {string} name
 */
async function valueToRemember(ui5, target, name) {
	const value = await ui5.valueOf(await target.findField({ strict: true }));
	if (!value) {
		throw new Error(`${target} is empty: nothing to remember as "${name}"`);
	}
	return value;
}

/** Registers the When steps with a When from playwright-bdd, sandbox-playwright-gherkin or any Cucumber. */
export function whenSteps({ When }) {
	/**
	 * @example When I press the button "Save"
	 * @example When I press the 2. row
	 * @example When I press "Accept" at the "dialog"
	 * @example When I press the link "Details" in the row "HT-1000"
	 */
	defineSentence(When, "I press <target>", async ({ ui5 }, target) => {
		await ui5.press(await target.find({ strict: true }));
	});

	/** @example When I hover over the button "Info" */
	defineSentence(When, "I hover over <target>", async ({ ui5 }, target) => {
		await ui5.hover(await target.find({ strict: true }));
	});

	/**
	 * Into an input found by label, accessible name, placeholder, or position.
	 * @example When I write "Jane Doe" into "Name"
	 * @example When I write "Notebook" into the 1. input at the "dialog"
	 */
	defineSentence(When, "I write {string} into <target>", async ({ ui5 }, target, value) => {
		await ui5.write(await target.findField({ editable: true, strict: true }), value);
	});

	/** Select, ComboBox, MultiComboBox. @example When I select "Germany" in "Country" */
	defineSentence(When, "I select {string} in <target>", async ({ ui5 }, target, value) => {
		await ui5.select(await target.findField({ strict: true }), value);
	});

	/** Into the focused field, keeping the focus (suggestions stay open). @example When I write "Note" */
	When("I write {string}", async ({ ui5 }, text) => {
		await ui5.type(text);
	});

	/** Keys as Playwright names them: Enter, Escape, Tab, ArrowDown, Control+A. @example When I press "Enter" key */
	When("I press {string} key", async ({ ui5 }, key) => {
		await ui5.pressKey(key);
	});

	/** The browser's back button. @example When I go back */
	When("I go back", async ({ ui5 }) => {
		await ui5.goBack();
	});

	/**
	 * Keeps an input's value or a field's text for later steps of the scenario, which use it as
	 * $name: create something, remember its ID, find it again in another app.
	 * @example When I remember the value of "Customer" as "customer"
	 */
	defineSentence(When, "I remember the value of <target> as {string}", async ({ ui5 }, target, name) => {
		ui5.remember(name, await valueToRemember(ui5, target, name));
	});

	/**
	 * The ID of a field shown as "Description (ID)", as Fiori elements shows keys with their text:
	 * the part in the last parentheses, else the whole value.
	 * @example When I remember the ID of "Travel" as "travel"
	 */
	defineSentence(When, "I remember the ID of <target> as {string}", async ({ ui5 }, target, name) => {
		const value = await valueToRemember(ui5, target, name);
		ui5.remember(name, value.match(/\(([^()]+)\)\s*$/)?.[1].trim() ?? value);
	});

	/** Following steps look only at this area. @example When I look at the "page footer" */
	When("I look at the {string}", async ({ ui5 }, area) => {
		await ui5.lookAt(area);
	});

	When("I look at the whole page", async ({ ui5 }) => {
		await ui5.lookAt(null);
	});

	When("I open the toolbar overflow if present", async ({ ui5 }) => {
		await ui5.openToolbarOverflowIfPresent();
	});

	/** Opens the Playwright inspector. */
	When("I debug", async ({ page }) => {
		await page.pause();
	});
}

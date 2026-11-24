import { expect } from "@playwright/test";
import { When } from "../fixtures.js";
import { firstVisible, userClick, waitForSettled } from "../dom.js";
import { define, locate, resolve } from "./grammar.js";

// Steps that act. See grammar.js for targets and locations.

/**
 * @example When I press the button "Save"
 * @example When I press the 2. row
 * @example When I press "Accept" at the "dialog"
 * @example When I press the link "Details" in the row "HT-1000"
 */
define(When, { before: "I press " }, async ({ ui5 }, ref) => {
	const target = await resolve(ui5, ref, { strict: true });
	await userClick(target);
	ui5.last = target;
	await waitForSettled(ui5.page);
});

/** @example When I hover over the button "Info" */
define(When, { before: "I hover over " }, async ({ ui5 }, ref) => {
	const target = await resolve(ui5, ref, { strict: true });
	await target.hover();
	ui5.last = target;
});

/**
 * Writes into an input found by its label, accessible name or placeholder (or by position).
 * UI5 fires its change event when the field loses focus, so the step leaves the field.
 * @example When I write "Jane Doe" into "Name"
 * @example When I write "Notebook" into the 1. input at the "dialog"
 */
define(When, { before: "I write {string} into " }, async ({ ui5 }, ref, value) => {
	const input = await resolve(ui5, ref, { input: true, strict: true });
	await userClick(input);
	await input.fill(value);
	await input.blur();
	ui5.last = input;
	await waitForSettled(ui5.page);
});

/** Types into the focused field, keeping the focus (suggestions stay open). @example When I write "Note" */
When("I write {string}", async ({ page, ui5 }, text) => {
	await page.keyboard.type(text);
	await waitForSettled(ui5.page);
});

/** Playwright key names: Enter, Escape, Tab, ArrowDown, Control+A ... @example When I press "Enter" key */
When("I press {string} key", async ({ page, ui5 }, key) => {
	await page.keyboard.press(key);
	await waitForSettled(ui5.page);
});

/**
 * Select, ComboBox, MultiComboBox ...: opens the list and picks the option.
 * @example When I select "Germany" in "Country"
 */
define(When, { before: "I select {string} in " }, async ({ ui5 }, ref, value) => {
	const box = await resolve(ui5, ref, { input: true, strict: true });
	await userClick(box);
	if (!(await ui5.page.locator("[role=listbox]:visible").count())) {
		await box.press("F4"); // ComboBox: the arrow is not focusable, F4 opens the list
	}
	const popup = ui5.page.locator(".sapMPopover:visible, .sapMDialog:visible, .sapMSltPicker:visible").last();
	const choice = await firstVisible([
		popup.getByRole("option", { name: value, exact: true }),
		popup.getByRole("option", { name: value }),
		popup.getByRole("option").filter({ hasText: value })
	], { what: `option "${value}"` });
	await userClick(choice);
	if (!(await box.evaluate((el) => !!el.closest(".sapMMultiComboBox")))) {
		await expect(popup).toBeHidden(); // single selection closes the list
	}
	ui5.last = box;
	await waitForSettled(ui5.page);
});

/**
 * Following steps look only at this area, until "I look at the whole page" or a new site.
 * @example When I look at the "page footer"
 */
When("I look at the {string}", async ({ ui5 }, name) => {
	await locate(ui5, { kind: "area", name });
	ui5.focusArea = name;
});

When("I look at the whole page", async ({ ui5 }) => {
	ui5.focusArea = null;
});

/** Opens the Playwright inspector. */
When("I debug", async ({ page }) => {
	await page.pause();
});

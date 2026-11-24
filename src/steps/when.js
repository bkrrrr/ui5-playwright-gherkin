import { When } from "../fixtures.js";
import { anyCandidates, columnIndex, cells, control, controlCandidates, field, firstVisible, nthControl, rows, waitForNotBusy } from "../dom.js";

// Steps that act. Every step that names a control has variants to narrow where to look:
//   ... at the "page footer"           an area (see README for the list) or a titled region
//   ... in the 2. row                  a row of the table/list in view
//   ... in the row containing "HT-1000"

async function press(ui5, locator) {
	try {
		await locator.click({ timeout: 5_000 });
	} catch (e) {
		if (!/intercepts pointer events/.test(e.message)) {
			throw e;
		}
		// Parts of one UI5 control can cover each other (an icon over the Select's
		// button). A user clicks what they see: the control, so click its root element.
		await locator.locator("xpath=ancestor-or-self::*[@data-sap-ui][1]").click({ timeout: 5_000 });
	}
	ui5.last = locator;
	await waitForNotBusy(ui5.page);
}

async function rowContaining(root, text) {
	return firstVisible([rows(root).filter({ hasText: text })], { what: `row containing "${text}"` });
}

/** @example When I press the button "Save" */
When("I press the {word} {string}", async ({ ui5 }, word, text) => {
	await press(ui5, await control(await ui5.scope(), word, text));
});

/** @example When I press the button "Save" at the "page footer" */
When("I press the {word} {string} at the {string}", async ({ ui5 }, word, text, areaName) => {
	await press(ui5, await control(await ui5.area(areaName), word, text));
});

/** @example When I press the button "Set to Pass" in the 2. row */
When("I press the {word} {string} in the {int}. row", async ({ ui5 }, word, text, n) => {
	const row = await nthControl(await ui5.scope(), "row", n);
	await press(ui5, await control(row, word, text));
});

/** @example When I press the link "Details" in the row containing "HT-1000" */
When("I press the {word} {string} in the row containing {string}", async ({ ui5 }, word, text, key) => {
	await press(ui5, await control(await rowContaining(await ui5.scope(), key), word, text));
});

/** @example When I press the link in column "Supplier" of the row containing "HT-1000" */
When("I press the {word} in column {string} of the row containing {string}", async ({ ui5 }, word, column, key) => {
	const scope = await ui5.scope();
	const row = await rowContaining(scope, key);
	const table = row.locator("xpath=ancestor::*[@role='grid' or @role='treegrid' or self::table][1]");
	const cell = cells(row).nth(await columnIndex(table, column));
	await press(ui5, await nthControl(cell, word, 1));
});

/** @example When I press the 2. row */
When("I press the {int}. {word}", async ({ ui5 }, n, word) => {
	await press(ui5, await nthControl(await ui5.scope(), word, n));
});

/** @example When I press the 1. item at the "message popover" */
When("I press the {int}. {word} at the {string}", async ({ ui5 }, n, word, areaName) => {
	await press(ui5, await nthControl(await ui5.area(areaName), word, n));
});

/** @example When I press the row containing "HT-1000" */
When("I press the row containing {string}", async ({ ui5 }, key) => {
	await press(ui5, await rowContaining(await ui5.scope(), key));
});

/** Most general: anything with this text or name. @example When I press "Accept" */
When("I press {string}", async ({ ui5 }, text) => {
	await press(ui5, await firstVisible(anyCandidates(await ui5.scope(), text), { what: `"${text}"` }));
});

/** @example When I press "OK" at the "dialog" */
When("I press {string} at the {string}", async ({ ui5 }, text, areaName) => {
	await press(ui5, await firstVisible(anyCandidates(await ui5.area(areaName), text), { what: `"${text}"` }));
});

/** Keys as Playwright names them: Enter, Escape, Tab, ArrowDown, Control+A ... @example When I press "Enter" key */
When("I press {string} key", async ({ ui5, page }, key) => {
	await page.keyboard.press(key);
	await waitForNotBusy(ui5.page);
});

/** @example When I hover over the button "Info" */
When("I hover over the {word} {string}", async ({ ui5 }, word, text) => {
	const target = await control(await ui5.scope(), word, text);
	await target.hover();
	ui5.last = target;
});

async function write(ui5, input, value) {
	await input.click();
	await input.fill(value);
	ui5.last = input;
}

/**
 * Finds the input by label, accessible name or placeholder. The value is typed as a
 * user would; UI5's change event fires when the field loses focus or on Enter.
 * @example When I write into "Name": "Jane Doe"
 */
When("I write into {string}: {string}", async ({ ui5 }, label, value) => {
	await write(ui5, await field(await ui5.scope(), label), value);
	await ui5.last.blur();
});

/** @example When I write into "Name" at the "dialog": "Jane Doe" */
When("I write into {string} at the {string}: {string}", async ({ ui5 }, label, areaName, value) => {
	await write(ui5, await field(await ui5.area(areaName), label), value);
	await ui5.last.blur();
});

/** Types into the field that has the focus, e.g. after pressing it. @example When I type "abc" */
When("I type {string}", async ({ page, ui5 }, text) => {
	await page.keyboard.type(text);
	await waitForNotBusy(ui5.page);
});

/** @example When I search "Notebook" */
When("I search {string}", async ({ ui5 }, value) => {
	const scope = await ui5.scope();
	const search = await firstVisible([scope.getByRole("searchbox"), scope.locator(".sapMSF input")], { what: "search field" });
	await write(ui5, search, value);
	await search.press("Enter");
	await waitForNotBusy(ui5.page);
});

async function select(ui5, root, label, value) {
	const box = await field(root, label);
	await box.click();
	const listbox = ui5.page.locator("[role=listbox]:visible, .sapMSelectList:visible");
	if (!(await listbox.count())) {
		// ComboBox, MultiComboBox: the list opens with F4 (or the arrow, which is not focusable).
		await box.press("F4");
	}
	const popup = ui5.page.locator(".sapMPopover:visible, .sapMDialog:visible, .sapMSltPicker:visible").last();
	const choice = await firstVisible([
		popup.getByRole("option", { name: value, exact: true }),
		popup.getByRole("option", { name: value }),
		popup.getByRole("option").filter({ hasText: value })
	], { what: `option "${value}" of "${label}"` });
	await choice.click();
	ui5.last = box;
	await waitForNotBusy(ui5.page);
}

/** Select, ComboBox, MultiComboBox ... @example When I select "Germany" in "Country" */
When("I select {string} in {string}", async ({ ui5 }, value, label) => {
	await select(ui5, await ui5.scope(), label, value);
});

/** @example When I select "Germany" in "Country" at the "dialog" */
When("I select {string} in {string} at the {string}", async ({ ui5 }, value, label, areaName) => {
	await select(ui5, await ui5.area(areaName), label, value);
});

/**
 * Following steps look only at this area, until the next "I look at" or a new site.
 * @example When I look at the "page footer"
 */
When("I look at the {string}", async ({ ui5 }, areaName) => {
	await ui5.area(areaName);
	ui5.focusArea = areaName;
});

/** @example When I look at the whole page */
When("I look at the whole page", async ({ ui5 }) => {
	ui5.focusArea = null;
});

/**
 * In an open sort or group dialog (ViewSettingsDialog).
 * @example When I sort by "Price" in "Descending" order
 */
When("I {word} by {string} in {string} order", async ({ ui5 }, _setting, property, order) => {
	const dialog = await ui5.area("dialog");
	for (const text of [order, property]) {
		await press(ui5, await firstVisible(controlCandidates(dialog, "item", text), { what: `"${text}" in dialog` }));
	}
});

/** Opens the Playwright inspector. */
When("I debug", async ({ page }) => {
	await page.pause();
});

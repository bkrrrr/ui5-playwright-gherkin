import { expect } from "@playwright/test";
import { Then } from "../fixtures.js";
import { area, cells, columnIndex, control, controlCandidates, field, nthControl, rows } from "../dom.js";

// Steps that check. They wait (up to the expect timeout) for the expected state.

/** @example Then I should see the button "Save" */
Then("I should see the {word} {string}", async ({ ui5 }, word, text) => {
	await control(await ui5.scope(), word, text);
});

/** @example Then I should see the button "Save" at the "page footer" */
Then("I should see the {word} {string} at the {string}", async ({ ui5 }, word, text, areaName) => {
	await control(await ui5.area(areaName), word, text);
});

async function notVisible(root, word, text) {
	await expect.poll(async () => {
		for (const candidate of controlCandidates(root, word, text)) {
			if (await candidate.locator("visible=true").count()) {
				return "visible";
			}
		}
		return "not visible";
	}, { message: `${word} "${text}" is not visible` }).toBe("not visible");
}

/** @example Then I should not see the button "Save" */
Then("I should not see the {word} {string}", async ({ ui5 }, word, text) => {
	await notVisible(await ui5.scope(), word, text);
});

/** @example Then I should not see the button "Save" at the "page footer" */
Then("I should not see the {word} {string} at the {string}", async ({ ui5 }, word, text, areaName) => {
	await notVisible(await ui5.area(areaName), word, text);
});

/** @example Then I should see the page title "Products" */
Then("I should see the page title {string}", async ({ ui5 }, title) => {
	const header = await ui5.area("page title");
	await control(header, "title", title);
});

// --- states -------------------------------------------------------------------------

/**
 * State of an element, read from ARIA attributes and, for UI5-specific looks such as
 * "emphasized", from UI5's CSS classes (sapMBtnEmphasized ...).
 */
async function stateOf(locator, state) {
	const s = state.toLowerCase().replace(/[\s-]/g, "");
	switch (s) {
		case "enabled": return !(await isDisabled(locator));
		case "disabled": return isDisabled(locator);
		case "visible": case "displayed": return locator.isVisible();
		case "hidden": return !(await locator.isVisible());
		case "checked": case "on": return (await aria(locator, "checked")) === "true";
		case "unchecked": case "notchecked": case "off": return (await aria(locator, "checked")) !== "true";
		case "selected": return isSelected(locator);
		case "notselected": case "unselected": return !(await isSelected(locator));
		case "pressed": return (await aria(locator, "pressed")) === "true";
		case "notpressed": return (await aria(locator, "pressed")) !== "true";
		case "expanded": return (await aria(locator, "expanded")) === "true";
		case "collapsed": return (await aria(locator, "expanded")) === "false";
		case "focused": return locator.evaluate((el) => el.contains(document.activeElement));
		case "editable": return !(await isDisabled(locator)) && !(await isReadOnly(locator));
		case "readonly": return isReadOnly(locator);
		default: return hasLook(locator, state);
	}
}

/** aria-* of the element or, as UI5 often puts it on an inner element, of its first descendant having it. */
async function aria(locator, name) {
	return locator.evaluate((el, attr) => {
		const own = el.getAttribute(attr);
		return own ?? el.querySelector(`[${attr}]`)?.getAttribute(attr) ?? null;
	}, `aria-${name}`);
}

async function isDisabled(locator) {
	return locator.evaluate((el) => {
		const target = el.matches("input,textarea,button,select") ? el : el.querySelector("input,textarea,button,select") || el;
		return target.disabled === true || el.getAttribute("aria-disabled") === "true" ||
			/(^|\s)sap\w*Disabled(\s|$)/.test(el.className) || !!el.closest("[aria-disabled=true]");
	});
}

async function isReadOnly(locator) {
	return locator.evaluate((el) => {
		const input = el.matches("input,textarea") ? el : el.querySelector("input,textarea");
		return el.getAttribute("aria-readonly") === "true" || !!input?.readOnly;
	});
}

async function isSelected(locator) {
	return locator.evaluate((el) => ["aria-selected", "aria-checked", "aria-pressed", "aria-current"]
		.some((a) => ["true", "page", "step"].includes(el.getAttribute(a))) ||
		/(^|\s)sap\w*(Selected|Pressed|Active)(\s|$)/.test(el.className));
}

/** e.g. "emphasized" -> a UI5 class ending in "Emphasized" on the element or inside it. */
async function hasLook(locator, look) {
	const word = look.replace(/(^|\s)(\w)/g, (_, s, c) => c.toUpperCase());
	return locator.evaluate((el, w) => {
		const re = new RegExp(`(^|\\s)sap\\w*${w}(\\s|$)`);
		return re.test(el.className) || [...el.querySelectorAll("*")].some((d) => re.test(d.className?.baseVal ?? d.className));
	}, word);
}

async function expectState(locator, state, what) {
	await expect.poll(() => stateOf(locator, state), { message: `${what} is ${state}` }).toBe(true);
}

/** @example Then I expect that the button "Save" is "disabled" */
Then("I expect that the {word} {string} is {string}", async ({ ui5 }, word, text, state) => {
	const target = await control(await ui5.scope(), word, text);
	await expectState(target, state, `${word} "${text}"`);
});

/** @example Then I expect that the button "Save" at the "page footer" is "enabled" */
Then("I expect that the {word} {string} at the {string} is {string}", async ({ ui5 }, word, text, areaName, state) => {
	const target = await control(await ui5.area(areaName), word, text);
	await expectState(target, state, `${word} "${text}"`);
});

/** The control the last step acted on. @example Then the pressed button is "emphasized" */
Then("the pressed {word} is {string}", async ({ ui5 }, word, state) => {
	if (!ui5.last) {
		throw new Error("no control was pressed before");
	}
	await expectState(ui5.last, state, `the pressed ${word}`);
});

/** @example Then I expect that the 2. row is "selected" */
Then("I expect that the {int}. {word} is {string}", async ({ ui5 }, n, word, state) => {
	await expectState(await nthControl(await ui5.scope(), word, n), state, `${n}. ${word}`);
});

// --- inputs -------------------------------------------------------------------------

/** Value of an input, or the shown text of a Select. @example Then the value of "Name" is "Jane Doe" */
Then("the value of {string} is {string}", async ({ ui5 }, label, value) => {
	const input = await field(await ui5.scope(), label);
	// an <input> has a value; a UI5 Select shows its value as text
	await expect.poll(() => input.evaluate((el) => (el.matches("input,textarea") ? el.value : el.innerText).trim()),
		{ message: `value of "${label}"` }).toBe(value);
});

const VALUE_STATES = ["Error", "Warning", "Success", "Information"];

/**
 * Value state as UI5 renders it: a class like sapMInputBaseContentWrapperError on the
 * field's wrapper (aria-invalid for errors).
 * @example Then the value-state of "Email" is "Error"
 */
Then("the value-state of {string} is {string}", async ({ ui5 }, label, state) => {
	const input = await field(await ui5.scope(), label);
	const wanted = state.charAt(0).toUpperCase() + state.slice(1).toLowerCase();
	await expect.poll(() => input.evaluate((el, states) => {
		for (let node = el, depth = 0; node && depth < 6; node = node.parentElement, depth++) {
			const hit = states.find((s) => new RegExp(`(^|\\s)sapM\\w*(State|Wrapper)${s}(\\s|$)`).test(node.className));
			if (hit) {
				return hit;
			}
		}
		return el.getAttribute("aria-invalid") === "true" ? "Error" : "None";
	}, VALUE_STATES), { message: `value-state of "${label}"` }).toBe(wanted);
});

// --- popups -------------------------------------------------------------------------

function popup(page, word) {
	return word === "popover"
		? page.locator(".sapMPopover:visible")
		: page.locator(".sapMDialog:visible, [role=dialog]:visible, [role=alertdialog]:visible");
}

/** @example Then a dialog with the title "Confirm" is open */
Then("a {word} with the title {string} is open", async ({ page }, word, title) => {
	const open = popup(page, word).last();
	await expect(open).toBeVisible();
	// the title is a heading in the popup's header, and part of the popup's accessible name
	const heading = open.getByRole("heading", { name: title }).or(open.locator(".sapMTitle, .sapMDialogTitle").filter({ hasText: title }));
	const named = page.getByRole("dialog", { name: title }).or(page.getByRole("alertdialog", { name: title }));
	await expect(heading.or(named).first()).toBeVisible();
});

/** @example Then a popover with the content "Saved" is open */
Then("a {word} with the content {string} is open", async ({ page }, word, content) => {
	await expect(popup(page, word).last()).toContainText(content);
});

/** @example Then no dialog is open */
Then("no {word} is open", async ({ page }, word) => {
	await expect(popup(page, word)).toHaveCount(0);
});

/** @example Then I should see a message toast */
Then("I should see a message toast", async ({ page }) => {
	await expect(page.locator(".sapMMessageToast").last()).toBeVisible();
});

/** @example Then I should see a message toast with the text "Saved" */
Then("I should see a message toast with the text {string}", async ({ page }, text) => {
	await expect(page.locator(".sapMMessageToast").filter({ hasText: text }).last()).toBeVisible();
});

// --- tables and lists -----------------------------------------------------------------

async function container(ui5, word) {
	return area(ui5.page, await ui5.scope(), word.toLowerCase() === "list" ? "list" : "table");
}

/** Counts data rows/items. @example Then I see a table with 5 rows */
Then("I see a {word} with {int} row(s)", async ({ ui5 }, word, n) => {
	await expect(rows(await container(ui5, word))).toHaveCount(n);
});

/** @example Then I see a list with 3 items */
Then("I see a {word} with {int} item(s)", async ({ ui5 }, word, n) => {
	await expect(rows(await container(ui5, word))).toHaveCount(n);
});

/** @example Then the 1. row contains "HT-1000" */
Then("the {int}. row contains {string}", async ({ ui5 }, n, text) => {
	await expect(await nthControl(await ui5.scope(), "row", n)).toContainText(text);
});

/** @example Then I should see a row containing "HT-1000" */
Then("I should see a row containing {string}", async ({ ui5 }, text) => {
	await expect(rows(await ui5.scope()).filter({ hasText: text }).first()).toBeVisible();
});

/**
 * Checks cells by column header. $row is the 1-based row; $highlight checks the
 * row's highlight (Error, Warning, Success, Information).
 * @example
 *   Then some table rows should be
 *     | $row | Product   | Price  |
 *     | 1    | Notebook  | 956.00 |
 */
Then("some table row(s) should be", async ({ ui5 }, dataTable) => {
	const table = await container(ui5, "table");
	for (const expected of dataTable.hashes()) {
		const row = rows(table).nth(Number(expected.$row) - 1);
		for (const [key, value] of Object.entries(expected)) {
			if (key === "$row" || value === "") {
				continue;
			}
			if (key === "$highlight") {
				await expect(row.locator(`.sapMLIBHighlight${value}`), `row ${expected.$row} highlight`).toHaveCount(1);
				continue;
			}
			const cell = cells(row).nth(await columnIndex(table, key));
			await expect(cell, `row ${expected.$row}, column "${key}"`).toContainText(value);
		}
	}
});

// --- page -------------------------------------------------------------------------

/** @example Then the URL should contain "filter=open" */
Then("the URL should contain {string}", async ({ page }, part) => {
	await expect.poll(() => decodeURIComponent(decodeURIComponent(page.url()))).toContain(part);
});

/** Uncaught JavaScript errors since the site was opened. @example Then no errors occurred */
Then("no errors occurred", async ({ ui5 }) => {
	expect(ui5.errors.map((e) => e.message), "uncaught page errors").toEqual([]);
});

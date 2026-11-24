import { expect } from "@playwright/test";
import { Then } from "../fixtures.js";
import { cells, columnIndex, nthControl, ofKind, rows } from "../dom.js";
import { ANY, LOCATIONS, TARGETS, candidates, define, locate, resolve } from "./grammar.js";

// Steps that check. They wait (up to the expect timeout) for what they expect.
// See grammar.js for targets and locations.

/**
 * @example Then I should see the button "Save" at the "page footer"
 * @example Then I should see the text "Saved" at the "message toast"
 * @example Then I should see a dialog
 */
define(Then, { before: "I should see ", targets: [...TARGETS, ANY] }, async ({ ui5 }, ref) => {
	await resolve(ui5, ref);
});

/** @example Then I should not see the button "Save" @example Then I should not see a dialog */
define(Then, { before: "I should not see ", targets: [...TARGETS, ANY] }, async ({ ui5 }, ref) => {
	await expect.poll(async () => {
		let root;
		try {
			root = await locate(ui5, ref.location);
		} catch {
			return 0; // the location itself is gone
		}
		if (ref.target.kind === "nth") {
			const n = await nthControl(root, ref.target.word, ref.target.n, { timeout: 1 }).then(() => 1, () => 0);
			return n;
		}
		for (const candidate of candidates(root, ref.target)) {
			if (await candidate.locator("visible=true").count()) {
				return 1;
			}
		}
		return 0;
	}, { message: `${ref.describe} is not visible` }).toBe(0);
});

/**
 * States: enabled, disabled, visible, hidden, checked, unchecked, on, off, selected,
 * not selected, pressed, expanded, collapsed, focused, editable, read only; value states
 * Error, Warning, Success, Information; any other word is a UI5 look (emphasized ...).
 * @example Then I expect that the button "Save" is "disabled"
 * @example Then I expect that the 2. row is "selected"
 * @example Then I expect that "Email" is "Error"
 */
define(Then, { before: "I expect that ", after: " is {string}" }, async ({ ui5 }, ref, state) => {
	const inputish = /^(error|warning|success|information|editable|read ?only)$/i.test(state) && ref.target.kind === "text";
	const target = await resolve(ui5, ref, { input: inputish });
	await expect.poll(() => stateOf(target, state), { message: `${ref.describe} is ${state}` }).toBe(true);
});

/** Value of an input, or the shown text of a Select. @example Then the value of "Name" is "Jane Doe" */
define(Then, { before: "the value of ", after: " is {string}" }, async ({ ui5 }, ref, value) => {
	const input = await resolve(ui5, ref, { input: true });
	await expect.poll(() => input.evaluate((el) => (el.matches("input,textarea") ? el.value : el.innerText).trim()),
		{ message: `value of ${ref.describe}` }).toBe(value);
});

/** Counts visible elements of a kind; rows and items count data rows. @example Then I should see 5 rows at the "table" */
for (const location of LOCATIONS) {
	const step = async ({ ui5 }, n, words, ...args) => {
		const root = await locate(ui5, location.parse(args));
		const word = words.replace(/(xes|ches|shes|sses)$/, (m) => m.slice(0, -2)).replace(/s$/, "");
		await expect(ofKind(root, word), `${n} ${words}`).toHaveCount(n);
	};
	Object.defineProperty(step, "length", { value: 3 + location.size }); // for playwright-bdd's argument check
	Then(`I should see {int} {word}${location.expr}`, step);
}

/**
 * Cells by column header; $row is the 1-based row, $highlight the row's highlight
 * (Error, Warning, Success, Information).
 * @example
 *   Then I should see the rows
 *     | $row | Product           | Price  |
 *     | 1    | Notebook Basic 15 | 956.00 |
 */
for (const location of LOCATIONS.slice(0, 2)) {
	const step = async ({ ui5 }, ...args) => {
		const dataTable = args.pop();
		const root = await locate(ui5, location.parse(args));
		const table = (await root.locator("[role=grid], [role=treegrid], table").locator("visible=true").count())
			? root.locator("[role=grid], [role=treegrid], table").locator("visible=true").first()
			: root;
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
	};
	Object.defineProperty(step, "length", { value: 2 + location.size }); // fixtures, location, data table
	Then(`I should see the rows${location.expr}`, step);
}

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
		case "error": case "warning": case "success": case "information": return (await valueState(locator)) === s;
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

/**
 * Value state as UI5 renders it: a class like sapMInputBaseContentWrapperError on the
 * field or a wrapper around it (aria-invalid for errors).
 */
async function valueState(locator) {
	return locator.evaluate((el) => {
		const states = ["Error", "Warning", "Success", "Information"];
		for (let node = el, depth = 0; node && depth < 6; node = node.parentElement, depth++) {
			const hit = states.find((v) => new RegExp(`(^|\\s)sapM\\w*(State|Wrapper)${v}(\\s|$)`).test(node.className));
			if (hit) {
				return hit.toLowerCase();
			}
		}
		return el.getAttribute("aria-invalid") === "true" ? "error" : "none";
	});
}

/** e.g. "emphasized" -> a UI5 class ending in "Emphasized" on the element or inside it. */
async function hasLook(locator, look) {
	const word = look.replace(/(^|\s)(\w)/g, (_, s, c) => c.toUpperCase());
	return locator.evaluate((el, w) => {
		const re = new RegExp(`(^|\\s)sap\\w*${w}(\\s|$)`);
		return re.test(el.className) || [...el.querySelectorAll("*")].some((d) => re.test(d.className?.baseVal ?? d.className));
	}, word);
}

// --- page -------------------------------------------------------------------------

/** @example Then the URL should contain "filter=open" */
Then("the URL should contain {string}", async ({ page }, part) => {
	await expect.poll(() => decodeURIComponent(decodeURIComponent(page.url()))).toContain(part);
});

/** Uncaught JavaScript errors since the site was opened. @example Then no errors occurred */
Then("no errors occurred", async ({ ui5 }) => {
	expect(ui5.errors.map((e) => e.message), "uncaught page errors").toEqual([]);
});

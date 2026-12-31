// The states a step can ask for ("is pressed", "is read only"), on plain ARIA
import { expect, test } from "./test.js";
import { ElementState } from "../../src/state/ElementState.js";

const CONTROLS = `
	<button id="bold" aria-pressed="true">Bold</button>
	<button id="italic" aria-pressed="false">Italic</button>
	<button id="open" aria-expanded="true">Filters</button>
	<button id="closed" aria-expanded="false">Sorting</button>
	<input id="name">
	<input id="number" readonly>
	<input id="locked" disabled>
	<div id="amount" aria-readonly="true">12</div>
	<div id="date"><input readonly></div>
	<span id="gone" style="display:none">Gone</span>`;

for (const [state, id, opposite, otherId] of [
	["pressed", "bold", "not pressed", "italic"],
	["expanded", "open", "collapsed", "closed"],
	["editable", "name", "read only", "number"],
	["visible", "name", "hidden", "gone"]
]) {
	test(`${state} and ${opposite}`, async ({ page }) => {
		await page.setContent(CONTROLS);
		const one = new ElementState(page.locator(`#${id}`)), other = new ElementState(page.locator(`#${otherId}`));
		expect(await one.is(state)).toBe(true);
		expect(await one.is(opposite)).toBe(false);
		expect(await other.is(state)).toBe(false);
		expect(await other.is(opposite)).toBe(true);
	});
}

test("read only: said by the control or by the input in it; a disabled field is not editable", async ({ page }) => {
	await page.setContent(CONTROLS);
	expect(await new ElementState(page.locator("#amount")).is("readonly")).toBe(true);
	expect(await new ElementState(page.locator("#date")).is("readonly")).toBe(true);
	expect(await new ElementState(page.locator("#locked")).is("editable")).toBe(false);
});

test("focused: the control or something in it", async ({ page }) => {
	await page.setContent('<div id="field"><input></div><input id="other">');
	const field = new ElementState(page.locator("#field"));
	expect(await field.is("focused")).toBe(false);
	await page.locator("#field input").focus();
	expect(await field.is("focused")).toBe(true);
	expect(await new ElementState(page.locator("#other")).is("focused")).toBe(false);
});

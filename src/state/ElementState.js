// The state of an element as a user perceives it, read from the DOM: ARIA attributes and,
// for UI5-specific looks such as "emphasized", UI5's CSS classes (sapMBtnEmphasized ...).

import { STATES } from "../vocabulary/state.js";

export class ElementState {
	/** Every state is() knows, as steps.json lists them (src/vocabulary/state.js). */
	static STATES = STATES;

	/**
	 * @param {import("@playwright/test").Locator} locator
	 * @example await new ElementState(save).is("disabled")
	 */
	constructor(locator) {
		this.locator = locator;
	}

	/**
	 * Is the element in this state? Does not wait; poll it: `expect.poll(() => state.is("checked"))`.
	 * @param {string} state  one of STATES, or a UI5 look ("emphasized")
	 * @returns {Promise<boolean>}
	 */
	async is(state) {
		const s = state.toLowerCase().replace(/[\s-]/g, "");
		switch (s) {
			case "enabled": return !(await this.isDisabled());
			case "disabled": return this.isDisabled();
			case "visible": case "displayed": return this.locator.isVisible();
			case "hidden": return !(await this.locator.isVisible());
			case "checked": case "on": return (await this.aria("checked")) === "true";
			case "unchecked": case "notchecked": case "off": return (await this.aria("checked")) !== "true";
			case "selected": return this.isSelected();
			case "notselected": case "unselected": return !(await this.isSelected());
			case "pressed": return (await this.aria("pressed")) === "true";
			case "notpressed": return (await this.aria("pressed")) !== "true";
			case "expanded": return (await this.aria("expanded")) === "true";
			case "collapsed": return (await this.aria("expanded")) === "false";
			case "focused": return this.locator.evaluate((el) => el.contains(document.activeElement));
			case "editable": return !(await this.isDisabled()) && !(await this.isReadOnly());
			case "readonly": return this.isReadOnly();
			case "error": case "warning": case "success": case "information": return (await this.valueState()) === s;
			default: return this.hasLook(state);
		}
	}

	/**
	 * Value of an input, or the shown text of a Select or other control.
	 * @returns {Promise<string>}
	 */
	async value() {
		return this.locator.evaluate((el) => (el.matches("input,textarea") ? /** @type {HTMLInputElement} */ (el).value : /** @type {HTMLElement} */ (el).innerText).trim());
	}

	/** aria-* of the element or, as UI5 often puts it on an inner element, of its first descendant having it. */
	async aria(name) {
		return this.locator.evaluate((el, attribute) => el.getAttribute(attribute) ??
			el.querySelector(`[${attribute}]`)?.getAttribute(attribute) ?? null, `aria-${name}`);
	}

	async isDisabled() {
		return this.locator.evaluate((el) => {
			const control = el.matches("input,textarea,button,select") ? el : el.querySelector("input,textarea,button,select") || el;
			return /** @type {HTMLInputElement} */ (control).disabled === true || el.getAttribute("aria-disabled") === "true" ||
				/(^|\s)sap\w*Disabled(\s|$)/.test(el.className) || !!el.closest("[aria-disabled=true]");
		});
	}

	async isReadOnly() {
		return this.locator.evaluate((el) => {
			const input = el.matches("input,textarea") ? el : el.querySelector("input,textarea");
			return el.getAttribute("aria-readonly") === "true" || !!(/** @type {HTMLInputElement | null} */ (input))?.readOnly;
		});
	}

	async isSelected() {
		return this.locator.evaluate((el) => ["aria-selected", "aria-checked", "aria-pressed", "aria-current"]
			.some((attribute) => ["true", "page", "step"].includes(el.getAttribute(attribute))) ||
			/(^|\s)sap\w*(Selected|Pressed|Active)(\s|$)/.test(el.className));
	}

	/**
	 * Value state as UI5 renders it: a class like sapMInputBaseContentWrapperError on the
	 * field or a wrapper around it (aria-invalid for errors). "error", "warning" ... or "none".
	 */
	async valueState() {
		return this.locator.evaluate((el) => {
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

	/** "emphasized" -> a UI5 class ending in "Emphasized" on the element or inside it. */
	async hasLook(look) {
		const word = look.replace(/(^|\s)(\w)/g, (_, space, letter) => letter.toUpperCase())
			.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		return this.locator.evaluate((el, w) => {
			const looks = new RegExp(`(^|\\s)sap\\w*${w}(\\s|$)`);
			return looks.test(el.className) || [...el.querySelectorAll("*")].some((d) => looks.test((/** @type {any} */ (d.className))?.baseVal ?? d.className));
		}, word);
	}
}

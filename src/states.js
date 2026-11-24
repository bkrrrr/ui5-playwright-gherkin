// States of elements as a user perceives them, read from the DOM: ARIA attributes and,
// for UI5-specific looks such as "emphasized", UI5's CSS classes (sapMBtnEmphasized ...).

/** States `I expect that <target> is "<state>"` knows; any other word is a UI5 look. */
export const STATES = ["enabled", "disabled", "visible", "hidden", "checked", "unchecked", "on", "off", "selected",
	"not selected", "pressed", "not pressed", "expanded", "collapsed", "focused", "editable", "read only",
	"Error", "Warning", "Success", "Information", "<any UI5 look, e.g. emphasized>"];


/**
 * State of an element, read from ARIA attributes and, for UI5-specific looks such as
 * "emphasized", from UI5's CSS classes (sapMBtnEmphasized ...).
 */
export async function stateOf(locator, state) {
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

/** Value of an input, or the shown text of a Select / other control. */
export async function valueOf(locator) {
	return locator.evaluate((el) => (el.matches("input,textarea") ? el.value : el.innerText).trim());
}

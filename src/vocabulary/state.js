// <state>: the word in `I expect that the button "Save" is "disabled"`.
//
// Data only. The class that reads a state from the DOM is src/state/ElementState.js. steps.json lists
// them under "states".

/** States a user perceives, read from ARIA attributes. */
export const ARIA_STATES = ["enabled", "disabled", "visible", "hidden", "checked", "unchecked", "on", "off", "selected",
	"not selected", "pressed", "not pressed", "expanded", "collapsed", "focused", "editable", "read only"];

/** Value states of inputs, as UI5 shows them (a red or orange frame and a message). */
export const VALUE_STATES = ["Error", "Warning", "Success", "Information"];

/** States of an input: on a bare text (`I expect that "Email" is "Error"`) they mean the field with that label. */
export const INPUT_STATES = [...VALUE_STATES, "editable", "read only"];

/** Every state a step can check; any other word is a UI5 look (a CSS class like sapMBtnEmphasized). */
export const STATES = [...ARIA_STATES, ...VALUE_STATES, "<any UI5 look, e.g. emphasized>"];

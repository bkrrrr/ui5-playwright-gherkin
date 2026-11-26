// Recorded interactions -> steps. Pure rules, no browser: the host (the playground, the CLI)
// captures what the user does, names the elements with describe(), and hands over a list of
// interactions in order:
//
//   { kind: "open", site }                          Given I open the site "Products"
//   { kind: "press", target, role, field?, text? }  When I press <target>
//   { kind: "write", field, value }                 When I write "<value>" into <field>
//   { kind: "key", key }                            When I press "Enter" key
//   { kind: "check", step }                         a ready "Then ..." step (assertions from the menu)
//
// target: how describe() names the element (`the button "Save"`); field: how it names an input by
// its label (`"Name"`), for writing and selecting; text: an option's text.
//
// Rules:
//   - a press on a field followed by writing into it: only the writing
//   - writing several times into the same field in a row: the last value
//   - a press on a select box, then on an option: `I select "<option>" in <field>`
//   - no waits: the steps wait for UI5 themselves
//   - Given/When/Then, and And when the keyword repeats

import { quote } from "./describe.js";

const BOXES = new Set(["combobox", "listbox"]);

/** @returns {string[]} the steps, without indentation */
export function toSteps(interactions) {
	const steps = []; // { keyword, text, from }
	const add = (keyword, text, from) => steps.push({ keyword, text, from });
	const last = () => steps.at(-1);

	for (const item of interactions) {
		const previous = last()?.from;
		switch (item.kind) {
			case "open":
				add("Given", `I open the site ${quote(item.site)}`, item);
				break;
			case "press":
				if (item.role === "option" && previous?.kind === "press" && BOXES.has(previous.role) && previous.field) {
					steps.pop(); // the click that opened the list
					add("When", `I select ${quote(item.text ?? "")} in ${previous.field}`, { kind: "select", field: previous.field });
				} else {
					add("When", `I press ${item.target}`, item);
				}
				break;
			case "write":
				if (previous?.kind === "press" && previous.field === item.field) steps.pop(); // clicked into it first
				if (previous?.kind === "write" && previous.field === item.field) steps.pop(); // changed it again
				add("When", `I write ${quote(item.value)} into ${item.field}`, item);
				break;
			case "key":
				add("When", `I press ${quote(item.key)} key`, item);
				break;
			case "check":
				add("Then", item.step.replace(/^(Then|And)\s+/, ""), item);
				break;
			default:
				throw new Error(`unknown interaction "${item.kind}"`);
		}
	}

	let keyword = null;
	return steps.map((step) => {
		const shown = step.keyword === keyword ? "And" : step.keyword;
		keyword = step.keyword;
		return `${shown} ${step.text}`;
	});
}

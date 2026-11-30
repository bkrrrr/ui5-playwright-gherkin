// What a sample shows, as steps: the checks a user would make on sight, and the interactions
// worth trying. Every check is looked up with the package's own classes, so a check is only
// written when the step will find it.

import { Areas } from "../../src/find/Areas.js";
import { PAGE_AREAS } from "../../src/vocabulary/area.js";
import { Kind } from "../../src/find/Kind.js";
import { Finder } from "../../src/find/Finder.js";
import { Table } from "../../src/table/Table.js";
import { Waiting } from "../../src/page/Waiting.js";
import { usable } from "./Snapshot.js";

/** Named controls a user sees, as "I should see the <word> ...", and how many of each. */
const WORDS = {
	button: ["button", 3], link: ["link", 1], tab: ["tab", 2], checkbox: ["checkbox", 1], switch: ["switch", 1],
	radio: ["radio", 1], heading: ["title", 1], textbox: ["input", 2], combobox: ["input", 1], searchbox: ["input", 1],
	spinbutton: ["input", 1], slider: ["slider", 1]
};
/** Pressing these leaves the sample or changes it in ways a smoke test should not. */
const DONT_PRESS = /back|browse|delete|remove|close|logout|sign out|upload|download|print|share|e-?mail|full ?screen|open sap|homepage/i;
/** Unnamed controls are used by position ("the 1. combobox"), in this order of interest. */
const BY_POSITION = ["textbox", "searchbox", "combobox", "switch", "checkbox", "radio", "slider", "tab", "button"];
/** What kind of interaction a role gets; anything else is pressed. */
const INTERACTION = {
	checkbox: "toggle", switch: "toggle", radio: "choose", tab: "choose", textbox: "write", searchbox: "write",
	spinbutton: "write", combobox: "select", slider: "slide"
};

/** Runs in the page: can a user not use it (disabled or read-only)? */
const isUnusable = (el) => el.disabled === true || el.getAttribute("aria-disabled") === "true" ||
	el.getAttribute("aria-readonly") === "true" || el.readOnly === true || /(^|\s)sap\w*(Disabled|Readonly)(\s|$)/.test(el.className);

export class Inventory {
	/** @param {import("@playwright/test").Page} page  the sample, opened */
	constructor(page) {
		this.page = page;
		this.body = page.locator("body");
	}

	/**
	 * @param {ReturnType<import("./Snapshot.js").parseSnapshot>} nodes
	 * @returns {Promise<{ checks: string[], interactions: { kind: string, role: string, target: string }[] }>}
	 */
	async take(nodes) {
		const checks = [];
		const interactions = [];
		await this.#namedControls(nodes, checks, interactions);
		await this.#rows(checks, interactions);
		await this.#unnamedControls(interactions);
		return { checks, interactions: interactions.slice(0, 4) };
	}

	/** Keeps the checks that still hold in this (fresh) page: no states seen only while loading. */
	async stillVisible(checks) {
		await new Waiting(this.page).untilReady();
		await this.page.waitForTimeout(1000);
		const kept = [];
		for (const step of checks) {
			const match = step.match(/^I (?:should see|expect that) the (\w+) "(.+?)"(?: at the "(.+?)")?(?: is "(.+)")?$/);
			if (!match) {
				kept.push(step);
				continue;
			}
			const [, word, text, area] = match;
			const found = await this.#find(area, (root) => word === "row"
				? Finder.findOne([Table.rows(root).filter({ hasText: text })], { timeout: 3000 })
				: Kind.of(word).find(root, text, { timeout: 3000 }));
			if (found) {
				kept.push(step);
			}
		}
		return kept;
	}

	async #namedControls(nodes, checks, interactions) {
		// a name twice for the same word may resolve to the other element: leave it out
		const key = (node) => `${WORDS[node.role]?.[0]}:${node.name}`;
		const counts = new Map();
		nodes.forEach((node) => counts.set(key(node), (counts.get(key(node)) || 0) + 1));
		const used = new Map();
		for (const node of nodes) {
			const [word, max] = WORDS[node.role] || [];
			if (!word || !usable(node.name) || counts.get(key(node)) > 1 || (used.get(node.role) || 0) >= max) {
				continue;
			}
			const placed = await this.#place(word, node.name);
			if (!placed) {
				continue;
			}
			used.set(node.role, (used.get(node.role) || 0) + 1);
			const { element, area } = placed;
			const at = area ? ` at the "${area}"` : "";
			const target = `the ${word} "${node.name}"${at}`;
			checks.push(await this.#checkOf(element, target));
			const roleTaken = interactions.some((i) => i.role === node.role); // one interaction per role
			if (!roleTaken && await this.#worthInteracting(element, node)) {
				// a combo box is written and selected into as an input
				const targetWord = node.role === "combobox" ? "input" : word;
				const kind = INTERACTION[node.role] || "press";
				interactions.push({ kind, role: node.role, target: `the ${targetWord} "${node.name}"${at}` });
			}
		}
	}

	/** Finds a control on the page, says which area it is in, and checks the step finds it there. */
	async #place(word, name) {
		const kind = Kind.of(word);
		const anywhere = await this.#find("", (root) => kind.find(root, name, { timeout: 1500 }));
		if (!anywhere) {
			return null;
		}
		const area = await areaOf(anywhere);
		if (area === null) {
			return null;
		}
		const element = area ? await this.#find(area, (root) => kind.find(root, name, { timeout: 1500 })) : anywhere;
		return element ? { element, area } : null;
	}

	/** "I should see ...", or the state a user notices first: disabled, read only. */
	async #checkOf(element, target) {
		const unusable = await element.evaluate(isUnusable);
		const readOnly = unusable && await element.evaluate((el) => {
			const input = el.matches("input,textarea") ? el : el.querySelector("input,textarea");
			return !el.disabled && !input?.disabled && (el.getAttribute("aria-readonly") === "true" || !!input?.readOnly);
		});
		if (readOnly) {
			return `I expect that ${target} is "read only"`;
		}
		return unusable ? `I expect that ${target} is "disabled"` : `I should see ${target}`;
	}

	async #worthInteracting(element, node) {
		if (node.role === "heading" || await element.evaluate(isUnusable)) {
			return false;
		}
		const external = await element.evaluate((el) => /^https?:/.test(el.getAttribute("href") || ""));
		const typesText = ["textbox", "searchbox", "spinbutton"].includes(node.role);
		// a tab that is already selected collapses its tab bar when pressed: press another one
		const selectedTab = node.role === "tab" && node.flags.includes("[selected]");
		return !external && !selectedTab && !(!typesText && DONT_PRESS.test(node.name));
	}

	/** A row of a list or table, by its text, and pressing the first row. */
	async #rows(checks, interactions) {
		const texts = (await Table.rows(this.body).evaluateAll((rows) => rows.slice(0, 5).map((row) => row.innerText)))
			.flatMap((text) => text.split(/[\n\t]/).map((line) => line.trim()));
		const rowText = texts.find(usable);
		if (rowText) {
			checks.push(`I should see the row "${rowText}"`);
		}
		if (texts.length) {
			interactions.push({ kind: "row", role: "row", target: "the 1. row" });
		}
	}

	/** Controls without a name, by position: the first usable one of each role. */
	async #unnamedControls(interactions) {
		for (const role of BY_POSITION) {
			const covered = interactions.some((i) => i.role === role || (i.kind === "write" && INTERACTION[role] === "write"));
			if (covered) {
				continue;
			}
			const all = this.body.getByRole(role).locator("visible=true");
			const count = await all.count();
			for (let i = 0; i < count; i++) {
				if (!(await all.nth(i).evaluate(isUnusable))) {
					interactions.push({ kind: INTERACTION[role] || "press", role, target: `the ${i + 1}. ${role}` });
					break;
				}
			}
		}
	}

	/** Looks something up like a step does, in an area or the page; null when a user would not find it. */
	async #find(area, lookup) {
		try {
			const root = area ? await Areas.find(this.page, this.body, area, { timeout: 1500 }) : this.body;
			return await lookup(root);
		} catch {
			return null;
		}
	}
}

/** The page area an element is in ("page header", "page footer" or ""), null inside a dialog. */
async function areaOf(element) {
	return element.evaluate((el, areas) => {
		if (el.closest(".sapMDialog, .sapMPopover, [role=dialog], [role=alertdialog]")) {
			return null; // dialogs open at start are rare; leave them out
		}
		return ["page footer", "page header"].find((name) => el.closest(areas[name])) || "";
	}, PAGE_AREAS);
}

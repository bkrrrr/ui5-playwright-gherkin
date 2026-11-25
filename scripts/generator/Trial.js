// Tries one interaction in a fresh page with the package's real steps, watches what it does,
// and returns the steps to write: the action and the outcome a user would expect (a check box
// flipped, a tab selected, the value arrived, a dialog opened and closes on Escape). Every
// returned step has passed. Page errors are returned too: an interaction that makes the
// sample itself throw is left out.

import { userClick } from "../../src/find/click.js";
import { ControlKind } from "../../src/find/ControlKind.js";
import { Areas } from "../../src/find/Areas.js";
import { Waiting } from "../../src/page/Waiting.js";
import { ElementState } from "../../src/state/ElementState.js";
import { runStep, world } from "../step-runner.js";
import { usable } from "./Snapshot.js";

/** Dialogs and popovers that open because of an action (not an input's picker list). */
const DIALOGS_AND_POPOVERS = ".sapMDialog:visible, .sapMPopover:visible:not(.sapMSltPicker)";

export class Trial {
	/**
	 * @param {import("@playwright/test").Page} page  a new page, not opened yet
	 * @param {{ kind: string, role: string, target: string }} interaction
	 */
	constructor(page, interaction) {
		this.page = page;
		this.interaction = interaction;
		this.ui5 = world(page);
		this.waiting = new Waiting(page);
		this.steps = [];
		this.errors = [];
		page.on("pageerror", (error) => this.errors.push(error.message.split("\n")[0]));
	}

	/** @param {import("./SampleHost.js").SampleHost} host */
	async run(host, name) {
		const { kind, target } = this.interaction;
		try {
			await host.open(this.page, name);
			if (kind === "write") {
				await this.#write(target);
			} else if (kind === "select") {
				await this.#select(target);
			} else if (kind === "slide") {
				await this.#do(`I press ${target}`);
				await this.#do(`I press "ArrowRight" key`);
			} else {
				await this.#press(target, kind);
			}
			await this.page.waitForTimeout(300);
		} catch (error) {
			return { steps: [], errors: this.errors, failed: error.message.split("\n")[0] };
		}
		return { steps: this.steps, errors: this.errors };
	}

	async #write(target) {
		await this.#do(`I write "Test" into ${target}`);
		await this.#letAppReact();
		await this.#keepIfHolds(`the value of ${target} is "Test"`);
	}

	async #select(target) {
		const option = await this.#pickOption(await this.#element());
		if (!option) {
			// nothing to choose (an empty or "No data" list): it still opens and closes
			await this.#do(`I press ${target}`);
			await this.#do(`I press "Escape" key`);
			return;
		}
		await this.#do(`I select "${option}" in ${target}`);
		await this.#letAppReact();
		await this.#keepIfHolds(`the value of ${target} is "${option}"`);
	}

	async #press(target, kind) {
		const wasChecked = kind === "toggle" ? await new ElementState(await this.#element()).is("checked") : null;
		const popupsBefore = await this.#openPopups();
		await this.#do(`I press ${target}`);
		await this.#letAppReact();
		// a dialog or popover that opened is the outcome first; close it before looking further
		if (await this.#openPopups() > popupsBefore && !(await this.#seeAndClosePopup())) {
			return;
		}
		if (kind === "toggle") {
			const isSwitch = this.interaction.role === "switch";
			const state = wasChecked ? (isSwitch ? "off" : "unchecked") : (isSwitch ? "on" : "checked");
			await this.#keepIfHolds(`I expect that ${target} is "${state}"`);
		} else if (kind === "choose" || kind === "row") {
			const selected = await this.#element().then((el) => new ElementState(el).is("selected")).catch(() => false);
			if (selected) {
				await this.#keepIfHolds(`I expect that ${target} is "selected"`);
			}
		}
	}

	/** Sees the popup and closes it with Escape. false when Escape does not close it (stop there). */
	async #seeAndClosePopup() {
		const what = await this.page.locator(".sapMDialog:visible").count() ? "dialog" : "popover";
		if (!(await this.#keepIfHolds(`I should see a ${what}`))) {
			return true;
		}
		await this.#do(`I press "Escape" key`);
		await this.#letAppReact();
		if (await this.#keepIfHolds(`I should not see a ${what}`)) {
			return true;
		}
		this.steps.pop(); // the Escape that did not close it
		return false;
	}

	/** Runs a step; it must pass. */
	async #do(step) {
		await runStep(this.ui5, step);
		this.steps.push(step);
	}

	/**
	 * Keeps an outcome only if it still holds a moment later: apps validate, reformat,
	 * navigate or open dialogs after the action has settled.
	 */
	async #keepIfHolds(step) {
		try {
			await runStep(this.ui5, step);
			await this.page.waitForTimeout(700);
			await this.waiting.untilSettled();
			await runStep(this.ui5, step);
			this.steps.push(step);
			return true;
		} catch {
			return false;
		}
	}

	/** Dialogs, navigation and validation come right after an action settled. */
	async #letAppReact() {
		await this.page.waitForTimeout(500);
		await this.waiting.untilSettled();
	}

	#openPopups() {
		return this.page.locator(DIALOGS_AND_POPOVERS).count();
	}

	/** The element the interaction's target means, found the way the steps find it. */
	async #element() {
		const target = this.interaction.target;
		const match = target.match(/^the (?:(\d+)\. (\w+)|(\w+) "(.+?)")(?: at the "(.+)")?$/);
		const [, n, positionWord, word, text, area] = match;
		const body = this.page.locator("body");
		if (n) {
			return ControlKind.of(positionWord).nth(body, Number(n));
		}
		const root = area ? await Areas.find(this.page, body, area) : body;
		return ControlKind.of(word).find(root, text);
	}

	/** Opens a Select/ComboBox, reads an option other than the current value, and closes it again. */
	async #pickOption(box) {
		const current = await new ElementState(box).value().catch(() => "");
		await userClick(box);
		if (!(await this.page.locator("[role=listbox]:visible").count())) {
			await box.press("F4").catch(() => {});
		}
		// options may load only when the list opens (lazy loading): wait a little for them
		const list = this.page.locator(".sapMPopover:visible, .sapMDialog:visible, .sapMSltPicker:visible").last();
		const options = list.getByRole("option").locator("visible=true");
		await options.first().waitFor({ timeout: 5_000 }).catch(() => {});
		const names = await options.evaluateAll((els) => els.slice(0, 10).map((el) => el.innerText.replace(/\s+/g, " ").trim()));
		await this.page.keyboard.press("Escape");
		await this.waiting.untilSettled();
		// "No data" is rendered as an option too, but there is nothing to choose
		const unique = (name) => names.filter((other) => other === name).length === 1;
		return names.find((name) => usable(name) && name !== current && !/^no (data|items|results)/i.test(name) && unique(name));
	}
}

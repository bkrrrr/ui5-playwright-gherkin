// Records steps in a real browser page (Playwright): what the user does in the app becomes steps
// that replay. The page side is capture.js; this side names elements (describe) and does the
// held-back clicks with the steps' own press, so recording and replay behave the same.
//
//   const recorder = new Recorder(page, { onSteps: (steps) => console.log(steps) });
//   await recorder.start("http://localhost:8080/index.html");
//   ...                                  // the user works in the browser
//   const steps = await recorder.stop();
//
// The CLI (bin/ui5-playwright-gherkin.js record) is a host for it.

import { Ui5Page } from "../page/Ui5Page.js";
import { capture } from "./capture.js";
import { countCheck } from "./count.js";
import { describe, quote } from "./describe.js";
import { toSteps } from "./steps.js";
import { ODataRecorder } from "ui5-odata-vault/record";

const EDITABLE = "input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([readonly]), " +
	"textarea, [contenteditable=true]";
const HOVERABLE = "button, a[href], input, textarea, [role=button], [role=link], [role=tab], [role=checkbox], [role=radio], " +
	"[role=switch], [role=combobox], [role=option], [role=menuitem], [role=row], [role=listitem], [role=gridcell], [role=heading]";

export class Recorder {
	/**
	 * @param {import("@playwright/test").Page} page
	 * @param {object} [options]
	 * @param {Ui5Page} [options.ui5]            with the project's sites, if any
	 * @param {(steps: string[]) => void} [options.onSteps]  after every change
	 * @param {(message: string) => void} [options.onProblem]  an element no step can name, a failed click
	 * @param {boolean} [options.data]  also record the OData data the app reads (`data()`), for a mock server
	 */
	constructor(page, { ui5 = new Ui5Page(page), onSteps = () => {}, onProblem = () => {}, data = false } = {}) {
		this.page = page;
		this.withData = data;
		/** @type {ODataRecorder | null} */
		this.odata = null;
		/** @type {{ services: import("ui5-odata-vault/record").RecordedService[] } | null} */
		this.recordedData = null;
		this.ui5 = ui5;
		this.onSteps = onSteps;
		this.onProblem = onProblem;
		this.interactions = [];
		this.queue = Promise.resolve();
		this.pending = 0;
		this.recording = false;
		// every page the app loads gets the recorder's state: stopped means clicks are the user's
		this.page.on("load", () => this.#flag().catch(() => {}));
	}

	/** Loads the site as a new document, so the capture script runs: a change of the #hash alone would not. */
	async #open(site) {
		const before = this.page.url();
		await this.page.goto(this.ui5.sites.url(site));
		if (before.startsWith("http") && before.split("#")[0] === this.page.url().split("#")[0]) await this.page.reload();
	}

	#flag() {
		return this.page.evaluate((off) => { window.__ui5gRecordOff = off; }, !this.recording);
	}

	/**
	 * Opens the app and starts recording.
	 * @param {string} site  a site name of `ui5.sites`, or a URL
	 */
	async start(site) {
		this.recording = true;
		this.#recordData();
		await this.page.exposeBinding("__ui5gRecord", (_source, event) => this.#enqueue(event));
		// in every page the app loads, before the app's own scripts
		await this.page.addInitScript(capture, { hoverable: HOVERABLE, editable: EDITABLE, hint: "click: press · right-click: check" });
		this.interactions.push({ kind: "open", site }); // before what the user does while the app still starts
		await this.#open(site);
		await this.ui5.waiting.untilReady().catch(() => {}); // a login page first: no UI5 there yet
		this.#changed();
	}

	/** The steps so far. */
	steps() {
		return toSteps(this.interactions);
	}

	/**
	 * Waits until what the user did is recorded, and returns the steps. The page stays usable:
	 * clicks are the user's again, also after a navigation.
	 */
	async stop() {
		await this.queue;
		this.recording = false;
		await this.#flag().catch(() => {}); // the page may be closed
		this.recordedData = this.odata ? await this.odata.stop() : null;
		this.odata = null;
		return this.steps();
	}

	/**
	 * The OData data the app read while recording (option `data`), per service: rows per entity set,
	 * the state before the recording changed anything. Null without the option.
	 * @returns {Promise<{ services: import("ui5-odata-vault/record").RecordedService[] } | null>}
	 */
	async data() {
		return this.odata ? this.odata.result() : this.recordedData ?? null;
	}

	#recordData() {
		this.recordedData = null;
		if (!this.withData) return;
		this.odata?.stop();
		this.odata = new ODataRecorder(this.page);
		this.odata.start();
	}

	/** A new recording in the same page (after stop): opens the site, starts with no steps. */
	async restart(site) {
		await this.queue;
		this.interactions = [{ kind: "open", site }];
		this.recording = true;
		this.#recordData();
		await this.#open(site);
		await this.#flag();
		await this.ui5.waiting.untilReady().catch(() => {});
		this.#changed();
	}

	/** Recorded, and every held-back click done: the page is the user's again. */
	async idle() {
		while (this.pending) await this.queue;
	}

	#enqueue(event) {
		this.pending++;
		this.#busy(true);
		this.queue = this.queue.then(() => this.#handle(event))
			.catch((error) => this.onProblem(error.message))
			.finally(() => {
				if (--this.pending === 0) this.#busy(false);
			});
	}

	#busy(on) {
		this.page.evaluate((busy) => { document.documentElement.style.cursor = busy ? "progress" : ""; }, on).catch(() => {});
	}

	#changed() {
		this.onSteps(this.steps());
	}

	#marked(attribute, id) {
		return this.page.locator(`[${attribute}="${id}"]`);
	}

	async #name(element, options) {
		try {
			return await describe(this.ui5, element, options);
		} catch {
			return null;
		}
	}

	async #handle(event) {
		switch (event.kind) {
			case "write": {
				// typing stays native: UI5 may have rendered the field again (Enter), without the mark
				const marked = this.#marked("data-ui5g-target", event.id);
				const input = event.elementId ? marked.or(this.page.locator(`[id=${JSON.stringify(event.elementId)}]`)) : marked;
				const field = await this.#name(input, { input: true });
				if (field) this.interactions.push({ kind: "write", field: field.text, value: event.value });
				else this.onProblem(`no step can name the field with "${event.value}", so it was not recorded`);
				break;
			}
			case "press":
				await this.#press(this.#marked("data-ui5g-target", event.id), this.#marked("data-ui5g-press", event.pressId));
				break;
			case "key":
				this.interactions.push({ kind: "key", key: event.key });
				break;
			case "check":
				await this.#offerChecks(this.#marked("data-ui5g-target", event.id), event.x, event.y);
				return; // nothing recorded yet: the user picks a check
			case "checked":
				this.interactions.push({ kind: "check", step: event.step });
				break;
		}
		this.#changed();
	}

	async #press(target, control) {
		const seen = await this.#name(target);
		const { role, option } = await target.evaluate((el) => ({
			role: el.closest("[role]")?.getAttribute("role") ?? "",
			option: el.closest("[role=option]")?.innerText.replace(/[\u00AD\u200B]/g, "").replace(/\s+/g, " ").trim()
		}));
		if (seen || option) {
			const pressedRole = option ? "option" : (seen?.facts.role ?? role);
			const field = pressedRole === "combobox" ? (await this.#name(target, { input: true }))?.text : undefined;
			const text = option ?? seen.facts.names[0];
			const named = seen?.text ?? `the option ${quote(text)}`;
			this.interactions.push({ kind: "press", target: named, role: pressedRole, field, text });
		} else {
			this.onProblem("no step can name this element, so the click was not recorded");
		}
		// the click itself, the way the step does it; the page lets it through
		await this.page.evaluate(() => { window.__ui5gReplaying = true; });
		try {
			await this.ui5.press(control);
		} finally {
			// after a navigation, the new page has no flag
			await this.page.evaluate(() => { window.__ui5gReplaying = false; }).catch(() => {});
		}
	}

	async #offerChecks(target, x, y) {
		const seen = await this.#name(target);
		const count = await countCheck(this.ui5, target).catch(() => null);
		if (!seen && !count) {
			this.onProblem("no step can name this element, so there is nothing to check");
			return;
		}
		const state = await target.evaluate((el, editable) => {
			const control = el.closest("[role], input, textarea, button") ?? el;
			return {
				states: [
					control.getAttribute("aria-checked") === "true" && "checked",
					control.getAttribute("aria-selected") === "true" && "selected",
					(control.disabled || control.getAttribute("aria-disabled") === "true") && "disabled",
					control.getAttribute("aria-invalid") === "true" && "Error",
					control.getAttribute("aria-expanded") === "true" && "expanded"
				].filter(Boolean),
				value: el.matches(editable) ? el.value : null
			};
		}, EDITABLE);
		const steps = seen ? [`Then I should see ${seen.text}`] : [];
		if (state.value !== null) {
			const field = await this.#name(target, { input: true });
			if (field) steps.push(`Then the value of ${field.text} is ${quote(state.value)}`);
		}
		if (seen) steps.push(...state.states.map((name) => `Then I expect that ${seen.text} is "${name}"`));
		if (count) steps.push(count);
		await this.page.evaluate(([list, left, top]) => window.__ui5gMenu(list, left, top), [steps, x, y]);
	}
}

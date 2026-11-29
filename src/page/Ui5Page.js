// The UI5 app under test as a scenario sees it: what is open, where steps look, and the
// actions a user takes. One Ui5Page per scenario (the `ui5` fixture), like `this` in cucumber-js.

import { expect } from "#expect";
import { Areas, OPEN_POPUPS } from "../find/Areas.js";
import { Finder } from "../find/Finder.js";
import { userClick } from "../find/click.js";
import { Sites } from "./Sites.js";
import { Waiting } from "./Waiting.js";

export class Ui5Page {
	/**
	 * @param {import("@playwright/test").Page} page
	 * @param {object} options
	 * @param {Record<string, string>} [options.sites]        see Sites
	 * @param {Record<string, {width: number, height: number}>} [options.deviceSizes]  for "phone", "tablet" ...
	 * @param {string} [options.language]                      sap-language for every site
	 * @param {Map<string, string>} [options.remembered]       values of `I remember`, shared in a journey
	 * @param {string} [options.baseURL]                       what relative site URLs are relative to
	 */
	constructor(page, { sites = {}, deviceSizes = {}, language, remembered = new Map(), baseURL, users = {} } = {}) {
		/** Test users by role, for `I am logged in as`. */
		this.users = users;
		this.page = page;
		this.sites = new Sites(sites, language);
		this.deviceSizes = deviceSizes;
		this.waiting = new Waiting(page);
		/** The area steps look at after `I look at the "<area>"`. */
		this.focusArea = null;
		/** The control the last action used. */
		this.last = null;
		/** Values `I remember ... as "name"` kept for this scenario, used as $name in later steps. */
		this.remembered = remembered;
		this.baseURL = baseURL;
		/** Uncaught page errors, for `Then no errors occurred`. */
		this.errors = [];
		page.on("pageerror", (error) => this.errors.push(error));
	}

	/**
	 * The browser's back button: the previous page or, in a single-page app or the launchpad, the
	 * previous hash. Then waits as after any action (the app shown before may still be starting).
	 */
	async goBack() {
		this.focusArea = null;
		this.last = null;
		await this.waiting.untilUrlSteady();
		await this.page.goBack();
		await this.waiting.untilSettled();
	}

	/**
	 * Goes to a site the way a user would from where they are, without starting over: nothing when
	 * the site is already shown (its #hash and more), only the #hash when the page is already
	 * loaded (the launchpad switches apps), a full load otherwise.
	 */
	async navigate(name, parameters = []) {
		this.focusArea = null;
		this.last = null;
		const target = new URL(this.sites.url(name, parameters), this.baseURL ?? this.page.url());
		const [targetDocument, targetHash = ""] = target.href.split("#");
		const [document, hash = ""] = this.page.url().split("#");
		if (document === targetDocument && hash.startsWith(targetHash)) {
			await this.waiting.untilSettled();
			return;
		}
		await this.page.goto(target.href);
		await this.waiting.untilUrlSteady();
		await this.waiting.untilReady();
	}

	// --- remembered values -------------------------------------------------------------

	remember(name, value) {
		this.remembered.set(name.replace(/^\$/, ""), value);
	}

	/** A step's text with each $name replaced by what was remembered as "name". */
	recall(text) {
		return text.replace(/\$([A-Za-z][\w-]*)/g, (all, name) => {
			if (!this.remembered.has(name)) {
				const known = [...this.remembered.keys()].map((k) => `$${k}`).join(", ") || "nothing yet";
				throw new Error(`${all}: nothing remembered as "${name}" (remembered: ${known}). ` +
					`Remember it first: When I remember the value of "<field>" as "${name}"`);
			}
			return this.remembered.get(name);
		});
	}

	// --- where steps look ------------------------------------------------------------

	/** Opens a site by name or URL and waits until UI5 shows it. */
	async open(name, parameters = []) {
		this.focusArea = null;
		this.last = null;
		const before = this.page.url();
		await this.page.goto(this.sites.url(name, parameters));
		// The same page with another #hash only changes the hash: the app shown before stays until
		// the launchpad gets to it. Opening a site starts fresh, as a new browser tab would.
		if (before.startsWith("http") && before.split("#")[0] === this.page.url().split("#")[0]) {
			await this.page.reload();
		}
		await this.waiting.untilReady();
	}

	/**
	 * Where steps look when they name no area: the open dialog or popover (not an input's
	 * picker list), else the area looked at, else the page.
	 */
	async scope() {
		const popup = this.page.locator(OPEN_POPUPS).last();
		if (await popup.count()) {
			return popup;
		}
		return this.focusArea ? this.#findArea(this.#body(), this.focusArea) : this.#body();
	}

	/** An area of the page, inside the area looked at when there is one (popups are anywhere). */
	async area(name) {
		const insideFocus = this.focusArea && !/^(page|dialog|popover|message)/i.test(name);
		const within = insideFocus ? await this.#findArea(this.#body(), this.focusArea) : this.#body();
		return this.#findArea(within, name);
	}

	/**
	 * Logs in as the test user of a role (basic auth, as test systems use): from now on this page sends
	 * that user's login with every request to the app's own host, and only there.
	 */
	async logInAs(role) {
		const user = this.users[role];
		if (!user) {
			const known = Object.keys(this.users);
			throw new Error(`no test user for "${role}": ${known.length ? `the roles are ${known.join(", ")}` : "set ui5Users in the config"}`);
		}
		const origin = new URL(this.baseURL ?? Object.values(this.sites.patterns).find((u) => /^https?:/.test(u)) ?? this.page.url()).origin;
		const authorization = `Basic ${btoa(`${user.username}:${user.password ?? ""}`)}`; // btoa: also in the browser sandbox
		if (this.login) {
			await this.page.unroute(this.login.match, this.login.handler);
		}
		const match = (url) => url.origin === origin;
		const handler = (route) => route.continue({ headers: { ...route.request().headers(), authorization } });
		await this.page.route(match, handler);
		this.login = { match, handler };
	}

	/** Following steps look only at this area; null for the whole page. */
	async lookAt(name) {
		if (name) {
			await this.area(name);
		}
		this.focusArea = name;
	}

	// --- actions ------------------------------------------------------------------------

	async press(element) {
		// A press in a row leaves the list for its object. Like going back, wait until the list has
		// written its state into the URL (Fiori elements' sap-iapp-state, right after its rows show):
		// that write would undo a navigation started before it.
		if (await element.evaluate((el) => !!el.closest("[role=row]")).catch(() => false)) {
			await this.waiting.untilUrlSteady();
		}
		await userClick(element);
		await this.#done(element);
	}

	async hover(element) {
		await element.hover();
		this.last = element;
	}

	/** Fills an input and leaves it: UI5 fires its change event when the field loses focus. */
	async write(input, value) {
		await userClick(input);
		await input.fill(value);
		await input.blur();
		this.written = input;
		await this.#done(input);
	}

	/** Types into the focused field and keeps the focus (suggestions, search). */
	async type(text) {
		await this.page.keyboard.type(text);
		await this.waiting.untilSettled();
	}

	/**
	 * A key goes to the focused element. Writing leaves the field (for UI5's change event), so with
	 * nothing focused the key goes to the field written last: `I write "3" into "Search"`, then
	 * `I press "Enter" key` searches, as a user typing and pressing Enter would.
	 */
	async pressKey(key) {
		const nothingFocused = await this.page.evaluate(() => [null, document.body].includes(document.activeElement));
		if (nothingFocused && this.written && await this.written.isVisible().catch(() => false)) {
			await this.written.focus();
		}
		await this.page.keyboard.press(key);
		await this.waiting.untilSettled();
	}

	/** Opens a Select / ComboBox / MultiComboBox and picks the option. */
	async select(box, value) {
		const POPUPS = ".sapMPopover, .sapMDialog, .sapMSltPicker";
		const popups = this.page.locator(POPUPS.split(", ").map((p) => `${p}:visible`).join(", "));
		const values = popups.locator("[role=option], [role=gridcell]").locator("visible=true");
		await userClick(box);
		await this.waiting.untilSettled();
		if (!(await values.count())) {
			// ComboBox: the arrow is not focusable; a field with a dropdown value help (sap.ui.mdc)
			// opens on F4 too
			await box.press("F4");
		}
		const list = popups.last();
		// Options of a list; a dropdown value help (sap.ui.mdc) shows its values as table rows
		const option = await Finder.first([
			list.getByRole("option", { name: value, exact: true }),
			list.getByRole("gridcell", { name: value, exact: true }),
			list.getByRole("option", { name: value }),
			list.getByRole("option").filter({ hasText: value })
		], { what: `option "${value}"` });
		// The list the option is in, pinned: once it has closed, "the last visible popup" would be
		// another one, such as the dialog the box is in.
		const listId = await option.evaluate((el, popups) => el.closest(popups)?.id ?? "", POPUPS);
		await userClick(option);
		const multiSelect = await box.evaluate((el) => !!el.closest(".sapMMultiComboBox"));
		if (!multiSelect && listId) {
			await expect(this.page.locator(`[id="${listId}"]`)).toBeHidden(); // single selection closes the list
		}
		await this.#done(box);
	}

	// --- window size ------------------------------------------------------------------

	/** Size of a device name ("phone", "Tablet" ...), or undefined. */
	deviceSize(name) {
		const key = Object.keys(this.deviceSizes).find((k) => k.toLowerCase() === name.trim().toLowerCase());
		return key && this.deviceSizes[key];
	}

	/** Uses the window size of a device and reloads, as a user opening the app on it would. */
	async useDevice(name) {
		const size = this.deviceSize(name);
		if (!size) {
			throw new Error(`unknown device "${name}", known: ${Object.keys(this.deviceSizes).join(", ")}`);
		}
		await this.page.setViewportSize(size);
		if (this.page.url().startsWith("http")) {
			await this.page.reload();
			await this.waiting.untilReady();
		}
	}

	/** Resizes the window without reloading; responsive controls rearrange themselves. */
	async resize(size) {
		await this.page.setViewportSize(size);
		await this.waiting.untilSettled();
	}

	// --- helpers --------------------------------------------------------------------------

	async #done(element) {
		this.last = element;
		await this.waiting.untilSettled();
	}

	#body() {
		return this.page.locator("body");
	}

	#findArea(within, name) {
		return Areas.find(this.page, within, name);
	}
}

// The UI5 app under test as a scenario sees it: what is open, where steps look, how to find what a
// user means, and the actions a user takes. One Ui5Page per scenario (the `ui5` fixture), like `this`
// in cucumber-js. Every step of this package is made of these methods; your own steps use them too
// (see docs/api.md).

import { CucumberExpression, ParameterTypeRegistry } from "@cucumber/cucumber-expressions";
import { Areas } from "../find/Areas.js";
import { Field } from "../find/Field.js";
import { Finder, MATCH } from "../find/Finder.js";
import { Kind } from "../find/Kind.js";
import { userClick } from "../find/click.js";
import { TargetReference } from "../grammar/TargetReference.js";
import { ElementState } from "../state/ElementState.js";
import { Table } from "../table/Table.js";
import { OPEN_POPUPS, POPUP_AREAS } from "../vocabulary/area.js";
import { AtArea, InRowAt, InRowContaining, InScope, LOCATIONS } from "../vocabulary/location.js";
import { AnyWithText, KindWithText, SEEABLE_TARGETS } from "../vocabulary/target.js";
import { Sites } from "./Sites.js";
import { Waiting } from "./Waiting.js";
import { debug, debugging } from "../debug.js";

/** What holds back a page's load event: named when a load fails (UI5_DEBUG=load). */
const BLOCKS_LOAD = new Set(["document", "script", "stylesheet"]);

/**
 * The element a find found, by its id: each use of the found locator finds it anew (by its label: up to 200 ms on
 * a long form, every time), by id at once. UI5 keeps a control's ids when it renders it anew. Only where the find
 * saw a unique id in the top window (else the found locator itself).
 * @param {Locator} found
 * @returns {Locator}
 */
function pinned(found) {
	const id = found[MATCH]?.id;
	if (!id || typeof found.page !== "function") {
		return found;
	}
	return Object.assign(found.page().locator(`[id="${id.replace(/["\\]/g, "\\$&")}"]`), { [MATCH]: found[MATCH] });
}

/** @typedef {import("@playwright/test").Locator} Locator */
/** @typedef {import("@playwright/test").HTTPCredentials} Credentials */
/** @typedef {import("../find/Finder.js").FindOptions} FindOptions */
/**
 * Where to look, as a step's <location> says it; nothing: the open dialog, else the area looked at,
 * else the page.
 * @typedef {object} WhereOptions
 * @property {string} [at]  an area or a region's title: `at the "page footer"` is { at: "page footer" }
 * @property {string|number} [inRow]  a row by text (`in the row "HT-1000"`) or position (`in the 2. row`)
 */

/** What a system shows where the app should be: a UI5 view, or a page to sign in first (not a UI5 app's own field). */
const APP_OR_SIGN_IN = ".sapUiView, input[type=password]:visible";
const PASSWORD = "input[type=password]:visible";
const USER_NAME = "input:is([type=text], [type=email], :not([type])):visible";

/** Every <target><location> combination, as Cucumber expressions, for locate(). Made on first use. */
let patterns;
function targetPatterns() {
	const registry = new ParameterTypeRegistry();
	patterns ??= SEEABLE_TARGETS.flatMap((Target) => LOCATIONS.map((Location) => ({
		Target, Location, expression: new CucumberExpression(Target.expression + Location.expression, registry)
	})));
	return patterns;
}

export class Ui5Page {
	/**
	 * @param {import("@playwright/test").Page} page
	 * @param {object} options
	 * @param {Record<string, string>} [options.sites]        see Sites
	 * @param {Record<string, {width: number, height: number}>} [options.deviceSizes]  for "phone", "tablet" ...
	 * @param {string} [options.language]                      sap-language for every site
	 * @param {string} [options.animationMode]                 sap-ui-animation-mode for every site ("none")
	 * @param {Map<string, string>} [options.remembered]       values of `I remember`, shared in a journey
	 * @param {Record<string, {username: string, password: string}>} [options.users]  roles and their test users
	 * @param {Credentials | Credentials[]} [options.signIn]  who signs in where the system shows its sign-in page
	 *   instead of the app (S/4HANA's), as Playwright's httpCredentials: of a list the one for baseURL's origin;
	 *   a role's test user after `I am logged in as`
	 * @param {string} [options.baseURL]                       what relative site URLs are relative to
	 * @param {Record<string, string>} [options.urlParameters]  more URL parameters for every site (sap-client ...)
	 */
	constructor(page, {
		sites = {}, deviceSizes = {}, language, animationMode, remembered = new Map(), baseURL, users = {},
		signIn, urlParameters = {}
	} = {}) {
		/** Test users by role, for `I am logged in as`. */
		this.users = users;
		/** @type {{ username: string, password?: string } | undefined} */
		this.signIn = [signIn ?? []].flat()
			.find(({ origin }) => !origin || !baseURL || origin.toLowerCase() === new URL(baseURL).origin);
		this.page = page;
		this.sites = new Sites(sites, language, animationMode, urlParameters);
		/**
		 * ms spent loading pages (a site opened, a reload) or laying them out for a new window size: the step time
		 * limit does not count them.
		 */
		this.loading = 0;
		/**
		 * How many checks or actions the current step is: a macro's lines, a data table's rows. The step
		 * time limit allows its time once per part. Reset to 1 before every step.
		 */
		this.stepParts = 1;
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
		await this.#asAppTime(async () => {
			await this.#load(() => this.page.goto(target.href));
			await this.signInIfAsked();
			await this.waiting.untilUrlSteady({ always: true });
			await this.waiting.untilReady();
		});
	}

	// --- remembered values -------------------------------------------------------------

	/**
	 * Keeps a value for later steps, which use it as $name.
	 * @param {string} name  with or without $
	 * @param {string} value
	 */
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

	/**
	 * Opens a site by name or URL and waits until UI5 shows it.
	 * @param {string} name  a name of ui5Sites, or a URL or path
	 * @param {string[]} [parameters]  fill {0}, {1} ... of the site's URL
	 */
	async open(name, parameters = []) {
		this.focusArea = null;
		this.last = null;
		const before = this.page.url();
		await this.#asAppTime(async () => {
			await this.#load(() => this.page.goto(this.sites.url(name, parameters)));
			// The same page with another #hash only changes the hash: the app shown before stays until
			// the launchpad gets to it. Opening a site starts fresh, as a new browser tab would.
			if (before.startsWith("http") && before.split("#")[0] === this.page.url().split("#")[0]) {
				await this.#load(() => this.page.reload());
			}
			await this.signInIfAsked();
			await this.waiting.untilReady();
		});
	}

	/**
	 * Where steps look when they name no area: the open dialog or popover (not an input's
	 * picker list), else the area looked at, else the page.
	 * @returns {Promise<Locator>}
	 */
	async scope() {
		const popup = this.page.locator(OPEN_POPUPS).last();
		if (await popup.count()) {
			return popup;
		}
		return this.focusArea ? this.#findArea(this.#body(), this.focusArea) : this.#body();
	}

	/**
	 * Signs in when the system shows its sign-in page instead of the app (S/4HANA's: a name and a password on one
	 * page), and waits for the page after it. Without `signIn` it leaves the page alone.
	 */
	async signInIfAsked() {
		if (!this.signIn) {
			return;
		}
		const shown = this.page.locator(APP_OR_SIGN_IN).first();
		const asked = async () => {
			await shown.waitFor({ state: "attached", timeout: 30_000 });
			return await shown.getAttribute("type") === "password";
		};
		if (!await asked()) {
			return;
		}
		const { username, password = "" } = this.signIn;
		const field = this.page.locator(PASSWORD).first();
		await this.page.locator("form").filter({ has: this.page.locator(PASSWORD) }).locator(USER_NAME).first().fill(username);
		await field.fill(password);
		const next = this.page.waitForEvent("load");
		await field.press("Enter");
		await next;
		if (await asked()) {
			throw new Error(`the sign-in page did not accept the user "${username}": ${this.page.url()}`);
		}
	}

	/**
	 * Logs in as the test user of a role: from now on this page sends that user (basic auth, as test systems and
	 * S/4HANA take it) with every request to the app's own host, and only there; a sign-in page gets the same user.
	 */
	async logInAs(role) {
		const user = this.users[role];
		if (!user) {
			const known = Object.keys(this.users);
			throw new Error(`no test user for "${role}": ${known.length ? `the roles are ${known.join(", ")}` : "set ui5Users in the config"}`);
		}
		const origin = new URL(this.baseURL ?? Object.values(this.sites.patterns).find((u) => /^https?:/.test(u)) ?? this.page.url()).origin;
		const authorization = `Basic ${btoa(`${user.username}:${user.password ?? ""}`)}`; // btoa: also in the browser
		if (this.login) {
			await this.page.unroute(this.login.match, this.login.handler);
		}
		const match = (url) => url.origin === origin;
		const handler = (route) => route.continue({ headers: { ...route.request().headers(), authorization } });
		await this.page.route(match, handler);
		this.login = { match, handler };
		this.signIn = user;
	}

	/**
	 * Following steps look only at this area; null for the whole page.
	 * @param {string|null} name
	 */
	async lookAt(name) {
		if (name) {
			await this.findArea(name);
		}
		this.focusArea = name;
	}

	// --- finding what a user means ------------------------------------------------------
	// All of them wait until it shows (FindOptions.timeout), and look where a step without a
	// location looks unless WhereOptions say otherwise.

	/**
	 * A target and location from step text, the way the steps read it. Then find() it, findField()
	 * it, or ask isVisible().
	 * @param {string} text  `the button "Save" at the "page footer"`, `the 2. row`, `"Email"`, `a dialog`
	 * @returns {TargetReference}
	 * @example await ui5.press(await ui5.locate('the link "Details" in the row "HT-1000"').find({ strict: true }))
	 */
	locate(text) {
		const wanted = text.trim();
		for (const { Target, Location, expression } of targetPatterns()) {
			const values = expression.match(wanted)?.map((arg) => arg.getValue(null));
			if (values) {
				const size = (Target.expression.match(/\{\w+\}/g) || []).length;
				const [targetValues, locationValues] = [values.slice(0, size), values.slice(size)];
				return new TargetReference(this, Target.fromArgs(targetValues), Location.fromArgs(locationValues));
			}
		}
		throw new Error(`"${text}" is not a target: write it like the button "Save", the 2. row, "Save" or a dialog, ` +
			`optionally followed by at the "<area>", in the 2. row or in the row "<text>"`);
	}

	/**
	 * A control of a kind with that text or label: `the button "Save"`.
	 * @param {string} kind  a kind of src/vocabulary/kind.js: "button", "row", "tab" ...
	 * @param {string} text
	 * @param {FindOptions & WhereOptions} [options]
	 * @returns {Promise<Locator>}
	 * @example await ui5.findControl("button", "Save", { at: "page footer", strict: true })
	 */
	async findControl(kind, text, { at, inRow, ...options } = {}) {
		return this.#reference(new KindWithText(Kind.of(kind), text), { at, inRow }).find(options);
	}

	/**
	 * Anything with that text or label, as `"Save"` in a step: a control named so, a label, a text.
	 * @param {string} text
	 * @param {FindOptions & WhereOptions} [options]
	 * @returns {Promise<Locator>}
	 */
	async findText(text, { at, inRow, ...options } = {}) {
		return this.#reference(new AnyWithText(text), { at, inRow }).find(options);
	}

	/**
	 * A user input by its label, accessible name, placeholder or tooltip; for reading also a display
	 * field (the text next to its label).
	 * @param {string} label
	 * @param {FindOptions & WhereOptions & { editable?: boolean }} [options]  editable: only inputs a
	 *   user can type into
	 * @returns {Promise<Locator>}
	 * @example await ui5.write(await ui5.findField("Customer", { editable: true }), "ACME")
	 */
	async findField(label, { at, inRow, ...options } = {}) {
		return Field.find(await this.#root({ at, inRow }), label, options);
	}

	/**
	 * The n-th (1-based) visible element of a kind: `the 2. row`.
	 * @param {string} kind
	 * @param {number} position  1-based
	 * @param {{ timeout?: number } & WhereOptions} [options]
	 * @returns {Promise<Locator>}
	 */
	async findNth(kind, position, { at, inRow, timeout } = {}) {
		return Kind.of(kind).findNth(await this.#root({ at, inRow }), position, timeout ? { timeout } : {});
	}

	/**
	 * An area of the page, inside the area looked at when there is one (popups are anywhere).
	 * @param {string} name  of src/vocabulary/area.js ("page footer", "dialog" ...), or a region's title
	 * @returns {Promise<Locator>}
	 */
	async findArea(name) {
		const key = name.trim().toLowerCase();
		const insideFocus = this.focusArea && !/^(page|dialog|popover|message)/i.test(name) && !POPUP_AREAS[key];
		const within = insideFocus ? await this.#findArea(this.#body(), this.focusArea) : this.#body();
		return this.#findArea(within, name);
	}

	/**
	 * How many visible elements of a kind there are; rows count what the table reports (title
	 * counter, growing trigger, aria-rowcount). Does not wait: poll it.
	 * @param {string} kind  singular: "row", "button"
	 * @param {WhereOptions | Locator} [where]  where to look, or the element to look in
	 * @returns {Promise<number>}
	 * @example await expect.poll(() => ui5.count("row", { at: "table" })).toBe(3)
	 */
	async count(kind, where = {}) {
		return Kind.of(kind).count(await this.#root(where));
	}

	/**
	 * The state of an element as a user perceives it: `(await ui5.stateOf(save)).is("disabled")`.
	 * @param {Locator} element
	 * @returns {ElementState}
	 */
	stateOf(element) {
		return new ElementState(element);
	}

	/**
	 * An input's value, a Select's shown text, or a display field's text.
	 * @param {Locator} element
	 * @returns {Promise<string>}
	 */
	async valueOf(element) {
		return new ElementState(element).value();
	}

	/**
	 * The first visible table in a place (or the place itself): rows, cells by column header, columns.
	 * @param {WhereOptions | Locator} [where]  where to look, or the element to look in
	 * @returns {Promise<Table>}
	 * @example await (await ui5.table({ at: "Products" })).expectSomeRow({ Product: "Notebook", Price: "956.00" })
	 */
	async table(where = {}) {
		return Table.in(await this.#root(where));
	}

	/**
	 * The element WhereOptions name, or the Locator itself.
	 * @param {WhereOptions | Locator} where
	 * @returns {Promise<Locator>}
	 */
	async #root(where) {
		if (typeof (/** @type {Locator} */ (where)).locator === "function") {
			return /** @type {Locator} */ (where);
		}
		return this.#reference(null, /** @type {WhereOptions} */ (where)).root();
	}

	/** A TargetReference for a target and WhereOptions. @param {any} target @param {WhereOptions} [where] */
	#reference(target, where = {}) {
		const { at, inRow } = where;
		const location = at ? new AtArea(at)
			: typeof inRow === "number" ? new InRowAt(inRow)
				: typeof inRow === "string" ? new InRowContaining(inRow)
					: new InScope();
		return new TargetReference(this, target, location);
	}

	// --- actions ------------------------------------------------------------------------

	/**
	 * Clicks like a user, then waits until UI5 is done (not busy, popups opened, animations ended).
	 * @param {Locator} element  from a find method
	 * @example await ui5.press(await ui5.findControl("button", "Save", { strict: true }))
	 */
	async press(element) {
		// A press in a row leaves the list for its object. Like going back, wait until a Fiori elements
		// list has written its state into the URL (sap-iapp-state, right after its rows show): that
		// write would undo a navigation started before it.
		const inRow = element[MATCH]?.inRow ?? await element.evaluate((el) => !!el.closest("[role=row]")).catch(() => false);
		if (inRow) {
			await this.waiting.untilUrlSteady();
		}
		await userClick(element);
		await this.#done(element);
	}

	/** Opens a toolbar's "Additional Options" menu when the overflow trigger is visible. */
	async openToolbarOverflowIfPresent() {
		const overflow = this.locate('the button "Additional Options"');
		if (await overflow.isVisible()) {
			await this.press(await overflow.find({ strict: true }));
		}
	}

	/** @param {Locator} element */
	async hover(element) {
		await element.hover();
		this.last = element;
	}

	/**
	 * Fills an input and leaves it: UI5 fires its change event when the field loses focus.
	 * @param {Locator} input  from findField(label, { editable: true })
	 * @param {string} value
	 */
	async write(input, value) {
		const field = pinned(input);
		await userClick(field);
		await field.fill(value);
		await field.blur();
		this.written = field;
		await this.#done(field);
	}

	/**
	 * Types into the focused field and keeps the focus (suggestions, search).
	 * @param {string} text
	 */
	async type(text) {
		await this.page.keyboard.type(text);
		await this.waiting.untilSettled();
	}

	/**
	 * A key goes to the focused element. Writing leaves the field (for UI5's change event), so with
	 * nothing focused the key goes to the field written last: `I write "3" into "Search"`, then
	 * `I press "Enter" key` searches, as a user typing and pressing Enter would.
	 * @param {string} key  as Playwright names it: "Enter", "Escape", "Control+A"
	 */
	async pressKey(key) {
		const nothingFocused = await this.page.evaluate(() =>
			document.activeElement === null || document.activeElement === document.body);
		if (nothingFocused && this.written && await this.written.isVisible().catch(() => false)) {
			await this.written.focus();
		}
		await this.page.keyboard.press(key);
		await this.waiting.untilSettled();
	}

	/**
	 * Opens a Select / ComboBox / MultiComboBox (or a dropdown value help) and picks the option.
	 * @param {Locator} found  the box, from findField(label)
	 * @param {string} value  the option's text
	 */
	async select(found, value) {
		const box = pinned(found);
		const POPUPS = ".sapMPopover, .sapMDialog, .sapMSltPicker";
		const popups = this.page.locator(POPUPS.split(", ").map((p) => `${p}:visible`).join(", "));
		const values = popups.locator("[role=option], [role=gridcell]").locator("visible=true");
		// what the find saw of the box (else asked now, while the page is quiet: once the option is clicked
		// the list closes and every look waits)
		const comboBox = box[MATCH]?.comboBox ?? await box.evaluate((el) =>
			el.closest(".sapMMultiComboBox") ? "multi" : el.closest(".sapMComboBox") ? "single" : "");
		await userClick(box);
		if (comboBox) {
			// a click in a ComboBox's text does not open its list (its arrow is not focusable): F4 does
			await this.page.keyboard.press("F4");
		}
		await this.waiting.untilSettled();
		if (!(await values.count())) {
			// F4 again: a ComboBox that opened on the click closed on it; a field with a dropdown value help
			// (sap.ui.mdc) opens on F4 too
			await this.page.keyboard.press("F4");
		}
		const list = popups.last();
		// Options of a list; a dropdown value help (sap.ui.mdc) shows its values as table rows
		const option = await Finder.findOne([
			list.getByRole("option", { name: value, exact: true }),
			list.getByRole("gridcell", { name: value, exact: true }),
			list.getByRole("option", { name: value }),
			list.getByRole("option").filter({ hasText: value })
		], { what: `option "${value}"` });
		// The list the option is in, pinned: once it has closed, "the last visible popup" would be
		// another one, such as the dialog the box is in.
		const listId = option[MATCH]?.popup ?? await option.evaluate((el, popups) => el.closest(popups)?.id ?? "", POPUPS);
		await userClick(option);
		if (comboBox !== "multi" && listId) {
			// single selection closes the list; waitFor checks every frame, expect only every 100-500 ms. A popup
			// closing is the app's time, as one opening is (Waiting.moving)
			await this.#asAppTime(() => this.page.locator(`[id="${listId}"]`).waitFor({ state: "hidden" }));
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
		if (!this.page.url().startsWith("http")) {
			await this.page.setViewportSize(size);
			return;
		}
		// the page shown before rearranges itself for the new size and is then reloaded: all of it is the load
		await this.#asAppTime(async () => {
			await this.page.setViewportSize(size);
			await this.#load(() => this.page.reload());
			await this.signInIfAsked();
			await this.waiting.untilReady();
		});
	}

	/**
	 * Resizes the window without reloading; responsive controls rearrange themselves. That is the app's time,
	 * like a load: the browser applies the size only once the page has laid itself out anew.
	 */
	async resize(size) {
		await this.#asAppTime(async () => {
			await this.page.setViewportSize(size);
			await this.waiting.untilSettled();
		});
	}

	// --- helpers --------------------------------------------------------------------------

	/**
	 * ms of the app's own time so far (not the steps' doing): page loads and new layouts (a window resized), UI5
	 * showing itself busy, popups opening or closing and things moving, and the page's own work: its main thread
	 * blocked (long tasks: UI5 rendering a list) or waiting for its server (code loaded on first use, data). So the
	 * step time limit measures what a step adds, the same on a loaded machine as on an idle one.
	 */
	get appTime() {
		return this.loading + this.#waited;
	}

	/** What the waits counted as the app's time: UI5 busy, the page moving (popups, animations), its own work. */
	get #waited() {
		return this.waiting.busy + this.waiting.moving + this.waiting.work;
	}

	/**
	 * A page load (open, reload) or the page laid out for a new window size: its time goes to `loading`, which
	 * the step time limit leaves out. The part the
	 * waits already counted (UI5 busy while starting, the new page seen) is not counted twice.
	 */
	async #asAppTime(fn) {
		const start = Date.now();
		const counted = this.#waited;
		try {
			await fn();
		} finally {
			this.loading += Math.max(0, Date.now() - start - (this.#waited - counted));
		}
	}

	/**
	 * A page load (goto, reload). With UI5_DEBUG=load (off by default) it logs each load and its time, and
	 * one that fails says what it still waited for: the document, its scripts and style sheets, which hold back
	 * the load event. A page over a frame has no network events.
	 */
	async #load(fn) {
		const page = this.page;
		if (!debugging("load") || typeof page.on !== "function") {
			return fn();
		}
		const start = Date.now();
		const open = new Map();
		const started = (request) => {
			if (BLOCKS_LOAD.has(request.resourceType())) open.set(request, Date.now());
		};
		const ended = (request) => open.delete(request);
		page.on("request", started).on("requestfinished", ended).on("requestfailed", ended);
		try {
			const response = await fn();
			debug("load", `${page.url()} in ${Date.now() - start} ms`);
			return response;
		} catch (error) {
			const now = Date.now();
			const waiting = [...open].map(([request, at]) => `${request.url()} (${Math.round((now - at) / 1000)} s)`);
			if (waiting.length) error.message += `\nStill loading: ${waiting.join(", ")}`;
			debug("load", `failed after ${now - start} ms: ${error.message}`);
			throw error;
		} finally {
			page.off("request", started).off("requestfinished", ended).off("requestfailed", ended);
		}
	}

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

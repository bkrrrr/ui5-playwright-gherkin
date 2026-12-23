// Waiting for UI5 the way a user waits: until the page shows something, nothing is busy,
// popups have opened, and running animations (sliding columns) have ended.

import { expect } from "#expect";

/**
 * Visible busy indicators of UI5 (local busy state, BusyDialog, BusyIndicator), and a routing target's
 * placeholder: the block layer UI5 lays over a page while the next one loads. Fiori elements shows the
 * new address (an object page while it creates one) before that page, and the old page stays visible
 * under the layer meanwhile, its fields found by a step that does not wait.
 */
const BUSY = ".sapUiLocalBusyIndicator, .sapMBusyDialog, .sapUiBlockLayerOnly, .sapUiPlaceholder";
/** An open dialog or popover (not a BusyDialog): what the user works with while it is open. */
const OPEN_POPUP = "[role=dialog]:not(.sapMBusyDialog), [role=alertdialog]";
/**
 * Busy indicators that keep a user from working in an open dialog: the dialog's own, a BusyDialog,
 * the global BusyIndicator. A page busy behind the dialog does not: an app may keep a page busy
 * until the dialog is answered (an extension asking something while saving).
 */
const BUSY_FOR_POPUP = "[role=dialog] .sapUiLocalBusyIndicator, [role=alertdialog] .sapUiLocalBusyIndicator, .sapMBusyDialog, " +
	".sapUiBlockLayerOnly";
/**
 * Popups (dialogs, popovers) still opening: UI5 marks them until they have opened, on a timer
 * rather than a CSS animation. Meanwhile UI5 blocks keys in them and moves the focus into them
 * when done, so a field focused before that loses the focus again. Not a hint container: UI5's
 * invisible helper popup (opacity 0) keeps the mark for a second, and no user waits for it.
 */
const OPENING = ".sapUiPopupInitial:not(.sapUiHintContainer)";
/**
 * Popups closing: a dialog fading out has lost sapMDialogOpen, a popover fading out has
 * sapMPopoverOpacityTransition. Until they are gone a step would look into them (the open popup is
 * where steps look), so they are waited for like opening ones.
 */
const CLOSING = ".sapMDialog:not(.sapMDialogOpen), .sapMPopover.sapMPopoverOpacityTransition";
/**
 * A Fiori elements app, by its control ids: V2 templates ("…::sap.suite.ui.generic.template.ListReport…")
 * and V4 building blocks ("…--fe::table::Books::LineItem").
 */
const FIORI_ELEMENTS = "[id*='sap.suite.ui.generic.template'], [id*='--fe::']";
const SELECTORS = { BUSY, OPEN_POPUP, BUSY_FOR_POPUP, OPENING, CLOSING };

/**
 * What keeps a user waiting right now, in one look at the page (one round trip): busy (a visible busy
 * indicator; with a popup open only the popup's own), opening (a popup still opening or closing), animating (a
 * finite CSS animation that moves or resizes something; endless ones, busy dots and skeletons, and those that
 * only fade or colour, which stand in nobody's way, do not count: UI5 fades some content in even with
 * animations off, NumericContent's numbers). Visible as Playwright's :visible: a box and not
 * visibility: hidden. Looks after `frames` animation frames. Self-contained: it runs in the page.
 */
async function uiState({ BUSY, OPEN_POPUP, BUSY_FOR_POPUP, OPENING, CLOSING, frames }) {
	// Apps still starting count as busy: when done they set their initial focus (Fiori elements: the List Report's
	// search field) and would take it from a field a step has just clicked. Asked through their own APIs.

	/** The launchpad has not yet opened the app of the address (#Object-action): it is not its current app. */
	async function launching(page) {
		const intent = page.location.hash.replace(/^#/, "").split(/[?&]/)[0];
		if (!page.sap?.ushell?.Container || !/^[\w.]+-[\w.]+$/.test(intent) || intent === "Shell-home") return false;
		const lifeCycle = await page.sap.ushell.Container.getServiceAsync("AppLifeCycle").catch(() => null);
		const app = lifeCycle?.getCurrentApplication();
		if (!lifeCycle) return false;
		if (!app || app.homePage) return true;
		const shown = await app.getIntent?.().catch(() => null);
		return !!shown && `${shown.semanticObject}-${shown.action}` !== intent;
	}

	/** A shown page of a Fiori elements (V4) app is not ready yet. Only where Fiori elements is loaded. */
	function pageNotReady(page) {
		const AppComponent = page.sap?.ui?.require?.("sap/fe/core/AppComponent");
		if (!AppComponent) return false;
		const apps = Object.values(page.sap.ui.require("sap/ui/core/Component").registry.all())
			.filter((c) => c instanceof AppComponent && c.getRootControl()?.getDomRef()?.offsetParent);
		const notReady = (view) => view.getController().pageReady?.isPageReady() === false;
		return apps.some((app) => {
			try {
				return app.getRootViewController().getVisibleViews().some(notReady);
			} catch {
				return true; // between two pages
			}
		});
	}

	/**
	 * An ObjectPage (sap.uxap; every Fiori elements object page) still laying itself out after rendering (its
	 * sections' positions, the spacer that lets the last one scroll to the top): a tab of its anchor bar pressed
	 * meanwhile scrolls too short, and the tab is not selected. Asked through its own state (laid out once after
	 * rendering, a layout task pending); without it, ready.
	 */
	function objectPageLaying(page) {
		const ObjectPageLayout = page.sap?.ui?.require?.("sap/uxap/ObjectPageLayout");
		if (!ObjectPageLayout) return false;
		const Element = page.sap.ui.require("sap/ui/core/Element");
		const byId = (id) => Element?.getElementById?.(id) ?? page.sap.ui.getCore?.().byId(id);
		return [...document.querySelectorAll("div.sapUxAPObjectPageLayout")].some((el) => {
			const layout = /** @type {HTMLElement} */ (el).offsetParent && byId(el.id);
			return layout instanceof ObjectPageLayout &&
				(layout._bDomReady === false || !!layout._oLayoutTask?.isPending?.());
		});
	}

	// after an action, UI5 reacts in the next frames (renders, starts opening a popup): look after them
	for (let i = 0; i < frames; i++) {
		await new Promise((resolve) => {
			window.requestAnimationFrame(resolve);
			setTimeout(resolve, 100); // no frames while hidden
		});
	}
	// when the DOM last changed, for the Finder (describeMatches): a page still being drawn may yet
	// show a better match. Noted from the first look on, so after every action.
	const page = /** @type {any} */ (window);
	if (!page.__ui5Drawn) {
		page.__ui5Drawn = { at: Date.now() };
		new window.MutationObserver(() => {
			page.__ui5Drawn.at = Date.now();
		}).observe(document, { subtree: true, childList: true, characterData: true });
	}
	// the page's own work so far, which a step only waits through: ms its main thread was blocked by long tasks
	// (UI5 rendering a list, an app computing; Chromium only) or it waited for its server (requests: code loaded on
	// first use, data), as the union of those times. A request that never ends (a stream) is never reported
	if (!page.__ui5Work) {
		const spans = [];
		page.__ui5Work = { ms: 0 };
		const observer = new window.PerformanceObserver((list) => {
			for (const entry of list.getEntries()) {
				const end = entry instanceof window.PerformanceResourceTiming ? entry.responseEnd
					: entry.startTime + entry.duration;
				if (end > entry.startTime) spans.push([entry.startTime, end]);
			}
			spans.sort((a, b) => a[0] - b[0]);
			const merged = [];
			for (const [start, end] of spans) {
				const last = merged.at(-1);
				if (last && start <= last[1]) last[1] = Math.max(last[1], end);
				else merged.push([start, end]);
			}
			spans.splice(0, spans.length, ...merged);
			page.__ui5Work.ms = merged.reduce((total, [start, end]) => total + end - start, 0);
		});
		for (const type of ["longtask", "resource"]) {
			try {
				observer.observe({ type });
			} catch { /* not reported by this browser */ }
		}
	}
	const visible = (el) => {
		const box = el.getBoundingClientRect();
		return box.width > 0 && box.height > 0 && el.ownerDocument.defaultView.getComputedStyle(el).visibility !== "hidden";
	};
	const any = (selector) => [...document.querySelectorAll(selector)].some(visible);
	const looksOnly = /^(opacity|visibility|color|background|border-color|outline|box-shadow|text-shadow|filter|fill|stroke)/;
	const moves = (animation) => {
		const properties = animation.transitionProperty ? [animation.transitionProperty]
			: (animation.effect?.getKeyframes?.() ?? []).flatMap((frame) => Object.keys(frame))
				.filter((key) => !["offset", "computedOffset", "easing", "composite"].includes(key));
		return properties.some((property) => !looksOnly.test(property.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())));
	};
	const popupOpen = any(OPEN_POPUP);
	return {
		document: window.performance.timeOrigin,
		age: window.performance.now(),
		work: page.__ui5Work.ms,
		busy: any(popupOpen ? BUSY_FOR_POPUP : BUSY) || await launching(page) || pageNotReady(page) ||
			objectPageLaying(page),
		opening: any(OPENING) || any(CLOSING),
		animating: document.getAnimations().some((animation) => animation.playState === "running" &&
			Number.isFinite(animation.effect?.getComputedTiming?.().endTime ?? Infinity) && moves(animation))
	};
}

export class Waiting {
	/** @param {import("@playwright/test").Page} page */
	constructor(page) {
		this.page = page;
	}

	/** The address and since when it reads so, as far as these waits saw: for untilUrlSteady. */
	#seen = { url: "", at: 0 };

	/** Notes the address now; one that has not changed keeps the time it was first seen. */
	#note() {
		const url = this.page.url();
		if (url !== this.#seen.url) {
			this.#seen = { url, at: Date.now() };
		}
	}

	/** A UI5 view is rendered, something in it is visible, and nothing is busy. */
	async untilReady({ timeout = 30_000 } = {}) {
		await this.page.locator(".sapUiView").first().waitFor({ state: "attached", timeout });
		await expect(this.page.locator(".sapUiView :visible").first(), "a UI5 view shows content").toBeAttached({ timeout });
		await this.untilNotBusy({ timeout });
		this.#note();
	}

	/** ms spent waiting while UI5 showed itself busy: the app's time, which the step time limit leaves out. */
	busy = 0;

	/**
	 * ms spent waiting for the page to move: popups opening or closing (UI5 blocks keys meanwhile), animations that
	 * move or resize something (a column sliding; a transition UI5 runs even with animations off). The app's time too.
	 */
	moving = 0;

	/** ms of the pages' own work (long tasks, requests), as far as the looks saw: the app's time too. */
	work = 0;

	/** The page's own count at the last look; null: a new page, counted from its next look on. */
	#workSeen = /** @type {number | null} */ (0);

	/** The document of the last look (its performance.timeOrigin) and when that look was made. */
	#seenDocument = { origin: 0, at: 0 };

	/**
	 * @returns {Promise<{ document: number, age: number, work: number, busy: boolean, opening: boolean,
	 *   animating: boolean }>}
	 */
	async #state(frames = 0) {
		const at = Date.now();
		let state;
		try {
			state = await this.page.evaluate(uiState, { ...SELECTORS, frames });
		} catch (error) {
			if (!/context was destroyed|navigat/i.test(error.message)) {
				throw error;
			}
			await this.page.waitForLoadState("domcontentloaded").catch(() => {});
			return this.#state(frames);
		}
		const seen = this.#seenDocument;
		this.#seenDocument = { origin: state.document, at };
		if (seen.origin && state.document !== seen.origin) {
			// Another page was loaded since the last look (a link, the back button, a form sent): from when its
			// navigation started (not before the last look) until UI5 shows a view there is the app's time.
			const started = Math.max(Date.now() - state.age, seen.at);
			await this.page.locator(".sapUiView :visible").first().waitFor({ state: "attached", timeout: 10_000 }).catch(() => {});
			this.busy += Date.now() - started;
			this.#workSeen = null;
			this.#seenDocument.at = Date.now();
			return this.#state(frames);
		}
		this.work += Math.max(0, state.work - (this.#workSeen ?? state.work));
		this.#workSeen = state.work;
		return state;
	}

	/**
	 * One look, to bring `work` up to date: the page's own work is read only when a wait looks, and a step that
	 * only finds something (I should see a dialog) does not wait, while the page builds what it finds.
	 */
	async look() {
		await this.#state().catch(() => {}); // the page closed: nothing more to count
	}

	async untilNotBusy({ timeout = 10_000 } = {}) {
		await this.#wait({ busy: timeout });
	}

	/**
	 * No popup is still opening. Only popups already there: one that opens later (after a backend
	 * call, a fragment loaded on first use) is waited for by the step that names it (`at the "dialog"`).
	 */
	async untilPopupsOpened({ timeout = 5_000 } = {}) {
		await this.#wait({ busy: 0, opening: timeout });
	}

	/**
	 * Not busy, popups have opened, and finite CSS animations have ended. Busy fails after 10 s, a
	 * popup still opening 5 s after that; animations are waited for up to `timeout`, then it goes on.
	 */
	async untilSettled({ timeout = 2_000 } = {}) {
		this.#note();
		await this.#wait({ busy: 10_000, opening: 5_000, animations: timeout, frames: 2 });
	}

	/**
	 * Looks at the page (uiState) every 30 ms until what is asked for is over; when all is quiet at
	 * once, that is one round trip. expect's polling would wait 100, 250, 500 ms between looks, so a
	 * step would go on up to half a second after UI5 is done. Timeouts in ms, 0: not waited for;
	 * opening and animations count from when UI5 was last busy. Time seen busy goes into `busy`, popups opening or
	 * closing and animations into `moving`. The first
	 * look waits `frames` animation frames in the page (still one round trip): what an action set off starts.
	 */
	async #wait({ busy = 10_000, opening = 0, animations = 0, frames = 0 }) {
		let start = Date.now();
		let busySince = 0;
		let movingSince = 0;
		try {
			for (;;) {
				const state = await this.#state(frames);
				frames = 0;
				const now = Date.now();
				if (busy && state.busy) {
					busySince ||= now;
					if (now - start >= busy) {
						throw new Error(`UI5 is still busy after ${busy} ms`);
					}
				} else {
					if (busySince) {
						this.busy += now - busySince;
						busySince = 0;
						start = now;
					}
					if (opening && state.opening) {
						movingSince ||= now;
						if (now - start >= opening) {
							throw new Error(`a popup is still opening after ${opening} ms`);
						}
					} else if (animations && state.animating && now - start < animations) {
						movingSince ||= now;
					} else {
						if (movingSince) {
							this.moving += now - movingSince;
						}
						movingSince = 0;
						return;
					}
				}
				await this.page.waitForTimeout(30);
			}
		} finally {
			if (busySince) {
				this.busy += Date.now() - busySince;
			}
			if (movingSince) {
				this.moving += Date.now() - movingSince;
			}
		}
	}

	/**
	 * The address bar has stopped changing: Fiori elements apps write their state into the URL after
	 * they show (sap-iapp-state). Leaving before that interrupts them. `quiet` counts from when this
	 * address was first seen (the step before, a page load), not from now: an address that has not
	 * changed for that long needs no more waiting. Other apps do not write so: no wait for them, unless
	 * `always` (a page load). The time waited is the app's, which the step time limit leaves out.
	 */
	async untilUrlSteady({ quiet = 500, timeout = 5_000, always = false } = {}) {
		this.#note();
		if (Date.now() - this.#seen.at >= quiet) {
			return;
		}
		if (!always && !await this.page.locator(FIORI_ELEMENTS).count().catch(() => 0)) {
			return;
		}
		const start = Date.now();
		while (Date.now() - this.#seen.at < quiet && Date.now() < start + timeout) {
			await this.page.waitForTimeout(30);
			this.#note();
		}
		this.busy += Date.now() - start;
	}

}

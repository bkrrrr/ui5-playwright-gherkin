// Waiting for UI5 the way a user waits: until the page shows something, nothing is busy,
// popups have opened, and running animations (sliding columns) have ended.

import { expect } from "#expect";

/** Visible busy indicators of UI5 (local busy state, BusyDialog, BusyIndicator). */
const BUSY = ".sapUiLocalBusyIndicator:visible, .sapMBusyDialog:visible, .sapUiBlockLayerOnly:visible";
/** An open dialog or popover (not a BusyDialog): what the user works with while it is open. */
const OPEN_POPUP = "[role=dialog]:not(.sapMBusyDialog):visible, [role=alertdialog]:visible";
/**
 * Busy indicators that keep a user from working in an open dialog: the dialog's own, a BusyDialog,
 * the global BusyIndicator. A page busy behind the dialog does not: an app may keep a page busy
 * until the dialog is answered (an extension asking something while saving).
 */
const BUSY_FOR_POPUP = "[role=dialog] .sapUiLocalBusyIndicator:visible, [role=alertdialog] .sapUiLocalBusyIndicator:visible, .sapMBusyDialog:visible, .sapUiBlockLayerOnly:visible";
/**
 * Popups (dialogs, popovers) still opening: UI5 marks them until they have opened, on a timer
 * rather than a CSS animation. Meanwhile UI5 blocks keys in them and moves the focus into them
 * when done, so a field focused before that loses the focus again. Not a hint container: UI5's
 * invisible helper popup (opacity 0) keeps the mark for a second, and no user waits for it.
 */
const OPENING = ".sapUiPopupInitial:not(.sapUiHintContainer):visible";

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

	async untilNotBusy({ timeout = 10_000 } = {}) {
		const start = Date.now();
		let wasBusy = false;
		try {
			await this.#until(async () => {
				const popupOpen = (await this.page.locator(OPEN_POPUP).count()) > 0;
				const idle = (await this.page.locator(popupOpen ? BUSY_FOR_POPUP : BUSY).count()) === 0;
				wasBusy ||= !idle;
				return idle;
			}, timeout, "UI5 is still busy");
		} finally {
			if (wasBusy) {
				this.busy += Date.now() - start;
			}
		}
	}

	/**
	 * No popup is still opening. Only popups already there: one that opens later (after a backend
	 * call, a fragment loaded on first use) is waited for by the step that names it (`at the "dialog"`).
	 */
	async untilPopupsOpened({ timeout = 5_000 } = {}) {
		await this.#until(async () => (await this.page.locator(OPENING).count()) === 0, timeout, "a popup is still opening");
	}

	/**
	 * Checks until `done` says so, every 30 ms: expect's polling waits 100, 250, 500 ms between
	 * checks, so a step would go on up to half a second after UI5 is done.
	 */
	async #until(done, timeout, failure) {
		const deadline = Date.now() + timeout;
		while (!(await done())) {
			if (Date.now() >= deadline) {
				throw new Error(`${failure} after ${timeout} ms`);
			}
			await this.page.waitForTimeout(30);
		}
	}

	/**
	 * The address bar has stopped changing: apps write their state into the URL after they show
	 * (Fiori elements' sap-iapp-state). Leaving before that interrupts them. `quiet` counts from when
	 * this address was first seen (the step before, a page load), not from now: an address that has
	 * not changed for that long needs no more waiting.
	 */
	async untilUrlSteady({ quiet = 500, timeout = 5_000 } = {}) {
		const deadline = Date.now() + timeout;
		this.#note();
		while (Date.now() - this.#seen.at < quiet && Date.now() < deadline) {
			await this.page.waitForTimeout(30);
			this.#note();
		}
	}

	/**
	 * Not busy, popups have opened, and finite CSS animations have ended (document.getAnimations()).
	 * Endless animations (busy dots, skeletons) are ignored, and so is a MessageToast fading in or out:
	 * it stands in nobody's way (its fade takes a second). After `timeout` it goes on anyway.
	 */
	async untilSettled({ timeout = 2_000 } = {}) {
		this.#note();
		await this.untilNotBusy();
		await this.untilPopupsOpened();
		const animationsEnded = () => !document.getAnimations().some((animation) => animation.playState === "running" &&
			Number.isFinite(animation.effect?.getComputedTiming?.().endTime ?? Infinity) &&
			!animation.effect?.target?.closest?.(".sapMMessageToast"));
		await this.page.waitForFunction(animationsEnded, null, { timeout, polling: 50 }).catch(() => {});
	}
}

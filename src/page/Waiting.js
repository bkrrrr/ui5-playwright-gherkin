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
 * when done, so a field focused before that loses the focus again.
 */
const OPENING = ".sapUiPopupInitial:visible";

export class Waiting {
	/** @param {import("@playwright/test").Page} page */
	constructor(page) {
		this.page = page;
	}

	/** A UI5 view is rendered, something in it is visible, and nothing is busy. */
	async untilReady({ timeout = 30_000 } = {}) {
		await this.page.locator(".sapUiView").first().waitFor({ state: "attached", timeout });
		await expect(this.page.locator(".sapUiView :visible").first(), "a UI5 view shows content").toBeAttached({ timeout });
		await this.untilNotBusy({ timeout });
	}

	async untilNotBusy({ timeout = 10_000 } = {}) {
		await expect.poll(async () => {
			const popupOpen = (await this.page.locator(OPEN_POPUP).count()) > 0;
			return this.page.locator(popupOpen ? BUSY_FOR_POPUP : BUSY).count();
		}, { message: "UI5 is not busy", timeout }).toBe(0);
	}

	/**
	 * No popup is still opening. Only popups already there: one that opens later (after a backend
	 * call, a fragment loaded on first use) is waited for by the step that names it (`at the "dialog"`).
	 */
	async untilPopupsOpened({ timeout = 5_000 } = {}) {
		await expect(this.page.locator(OPENING), "popups have opened").toHaveCount(0, { timeout });
	}

	/**
	 * The address bar has stopped changing: apps write their state into the URL after they show
	 * (Fiori elements' sap-iapp-state). Leaving before that interrupts them.
	 */
	async untilUrlSteady({ quiet = 500, timeout = 5_000 } = {}) {
		const deadline = Date.now() + timeout;
		let url = this.page.url();
		let since = Date.now();
		while (Date.now() - since < quiet && Date.now() < deadline) {
			await this.page.waitForTimeout(50);
			if (this.page.url() !== url) {
				url = this.page.url();
				since = Date.now();
			}
		}
	}

	/**
	 * Not busy, popups have opened, and finite CSS animations have ended (document.getAnimations()).
	 * Endless animations (busy dots, skeletons) are ignored; after `timeout` it goes on anyway.
	 */
	async untilSettled({ timeout = 2_000 } = {}) {
		await this.untilNotBusy();
		await this.untilPopupsOpened();
		const animationsEnded = () => !document.getAnimations().some((animation) => animation.playState === "running" &&
			Number.isFinite(animation.effect?.getComputedTiming?.().endTime ?? Infinity));
		await this.page.waitForFunction(animationsEnded, null, { timeout, polling: 50 }).catch(() => {});
	}
}

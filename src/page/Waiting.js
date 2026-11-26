// Waiting for UI5 the way a user waits: until the page shows something, nothing is busy,
// popups have opened, and running animations (sliding columns) have ended.

import { expect } from "#expect";

/** Visible busy indicators of UI5 (local busy state, BusyDialog, BusyIndicator). */
const BUSY = ".sapUiLocalBusyIndicator:visible, .sapMBusyDialog:visible, .sapUiBlockLayerOnly:visible";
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
		await expect(this.page.locator(BUSY), "UI5 is not busy").toHaveCount(0, { timeout });
	}

	/**
	 * No popup is still opening. Only popups already there: one that opens later (after a backend
	 * call, a fragment loaded on first use) is waited for by the step that names it (`at the "dialog"`).
	 */
	async untilPopupsOpened({ timeout = 5_000 } = {}) {
		await expect(this.page.locator(OPENING), "popups have opened").toHaveCount(0, { timeout });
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

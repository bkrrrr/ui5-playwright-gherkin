// Waiting for UI5 the way a user waits: until the page shows something, nothing is busy,
// and running animations (opening popups, sliding columns) have ended.

import { expect } from "@playwright/test";

/** Visible busy indicators of UI5 (local busy state, BusyDialog, BusyIndicator). */
const BUSY = ".sapUiLocalBusyIndicator:visible, .sapMBusyDialog:visible, .sapUiBlockLayerOnly:visible";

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
	 * Not busy, and finite CSS animations have ended (document.getAnimations(), a DOM API).
	 * Endless animations (busy dots, skeletons) are ignored; after `timeout` it goes on anyway.
	 */
	async untilSettled({ timeout = 2_000 } = {}) {
		await this.untilNotBusy();
		const animationsEnded = () => !document.getAnimations().some((animation) => animation.playState === "running" &&
			Number.isFinite(animation.effect?.getComputedTiming?.().endTime ?? Infinity));
		await this.page.waitForFunction(animationsEnded, null, { timeout, polling: 50 }).catch(() => {});
	}
}

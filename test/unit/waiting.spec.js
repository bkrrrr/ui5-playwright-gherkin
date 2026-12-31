// What the steps wait for, and what they say when it does not end. The UI5 modules are stand-ins: only the few
// methods Waiting asks.
/* global window, document */
import { expect, test } from "./test.js";
import { Waiting } from "../../src/page/Waiting.js";

const box = (attributes) => `<div ${attributes} style="width:20px;height:20px"></div>`;

test("still busy at the end of the time: says so, and the time counts as the app's", async ({ page }) => {
	await page.setContent(box('class="sapUiLocalBusyIndicator"'));
	const waiting = new Waiting(page);
	await expect(waiting.untilNotBusy({ timeout: 200 })).rejects.toThrow("UI5 is still busy after 200 ms");
	expect(waiting.busy).toBeGreaterThanOrEqual(200);
});

test("a popup that never finishes opening: says so", async ({ page }) => {
	await page.setContent(box('class="sapUiPopupInitial"'));
	const waiting = new Waiting(page);
	await expect(waiting.untilPopupsOpened({ timeout: 200 })).rejects.toThrow("a popup is still opening after 200 ms");
	expect(waiting.moving).toBeGreaterThanOrEqual(200);
});

test("a closed page fails with Playwright's own error", async ({ page, context }) => {
	const closed = await context.newPage();
	await closed.close();
	await expect(new Waiting(closed).untilNotBusy()).rejects.toThrow(/closed/);
	await expect(new Waiting(page).untilNotBusy()).resolves.toBeUndefined();
});

test("an animation that moves something is waited for, one that only fades is not", async ({ page }) => {
	await page.setContent(box('id="box"'));
	const waiting = new Waiting(page);
	const animate = (from, to) => page.locator("#box").evaluate((el, frames) => {
		el.animate(frames, { duration: 600 });
	}, [from, to]);
	const running = () => page.evaluate(() => document.getAnimations().length);

	await animate({ transform: "none" }, { transform: "translateX(50px)" });
	await waiting.untilSettled();
	expect(await running()).toBe(0);
	expect(waiting.moving).toBeGreaterThan(0);

	const moved = waiting.moving;
	await animate({ opacity: 0 }, { opacity: 1 });
	await waiting.untilSettled();
	expect(waiting.moving).toBe(moved);
});

test("a Fiori elements page is waited for until it is ready, also between two pages", async ({ page }) => {
	await page.setContent(box('id="app"'));
	await page.evaluate(() => {
		class AppComponent {
			getRootControl() { return { getDomRef: () => document.getElementById("app") }; }
			getRootViewController() {
				if (window.app === "between two pages") throw new Error("no view yet");
				return { getVisibleViews: () => [{
					getController: () => ({ pageReady: { isPageReady: () => window.app === "ready" } })
				}] };
			}
		}
		const modules = {
			"sap/fe/core/AppComponent": AppComponent,
			"sap/ui/core/Component": { registry: { all: () => ({ app: new AppComponent(), other: {} }) } }
		};
		window.sap = { ui: { require: (name) => modules[name] } };
		window.app = "between two pages";
		setTimeout(() => { window.app = "loading"; }, 200);
		setTimeout(() => { window.app = "ready"; }, 400);
	});
	await new Waiting(page).untilNotBusy();
	expect(await page.evaluate(() => window.app)).toBe("ready");
});

test("an object page is waited for until it is laid out", async ({ page }) => {
	await page.setContent(box('id="layout" class="sapUxAPObjectPageLayout"'));
	await page.evaluate(() => {
		class ObjectPageLayout {
			_bDomReady = false;
			_oLayoutTask = { isPending: () => window.pending };
		}
		const layout = window.layout = new ObjectPageLayout();
		const modules = {
			"sap/uxap/ObjectPageLayout": ObjectPageLayout,
			"sap/ui/core/Element": { getElementById: (id) => id === "layout" ? layout : undefined }
		};
		window.sap = { ui: { require: (name) => modules[name] } };
		window.pending = true;
		setTimeout(() => { layout._bDomReady = true; }, 200);
		setTimeout(() => { window.pending = false; }, 400);
	});
	await new Waiting(page).untilNotBusy();
	expect(await page.evaluate(() => [window.layout._bDomReady, window.pending])).toEqual([true, false]);
});

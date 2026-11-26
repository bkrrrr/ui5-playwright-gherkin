// The steps in gherkin-sandbox: the same steps, run in a browser against an app in an iframe.
//
//   import { mount } from "gherkin-sandbox/ui";
//   import * as ui5 from "ui5-playwright-gherkin/sandbox";
//   mount(element, { app, steps: [ui5.steps], world: ui5.world({ sites: { Orders: "#/orders" } }) });

import { Ui5Page } from "./page/Ui5Page.js";
import { defineSteps } from "./steps/index.js";

export { defineSteps, Ui5Page };

/** The steps as a gherkin-sandbox step package. */
export const steps = { name: "ui5-playwright-gherkin", define: defineSteps };

/**
 * The world for gherkin-sandbox: its page and a Ui5Page on it, as the `ui5` fixture is in Playwright.
 * @param {object} [options]  as the ui5Sites, ui5DeviceSizes and ui5Language options in Playwright
 * @param {Record<string, string>} [options.sites]
 * @param {Record<string, { width: number, height: number }>} [options.deviceSizes]
 * @param {string} [options.language]
 */
export function world({ sites = {}, deviceSizes = DEVICE_SIZES, language } = {}) {
	return ({ page }) => ({ page, ui5: new Ui5Page(page, { sites, deviceSizes, language }) });
}

const DEVICE_SIZES = {
	phone: { width: 390, height: 844 },
	tablet: { width: 1024, height: 768 },
	desktop: { width: 1440, height: 900 }
};

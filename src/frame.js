// A page with Playwright's API over a same-origin frame, in the browser (sandbox-playwright-gherkin's DOM page):
// what ./runner runs the steps against where there is no Playwright, such as a launchpad tile or the sandbox page.
// The frame's OData data is recorded with ./record's watchFrameData.

import { createPage } from "sandbox-playwright-gherkin/dom";

/**
 * @param {object} options
 * @param {HTMLIFrameElement} options.frame  the app, same origin
 * @param {string} options.baseURL  what relative URLs (sites) resolve against
 * @param {number} [options.timeout]  ms an action or assertion waits (default 10 s)
 * @param {AbortSignal} [options.signal]
 * @param {() => number} [options.delay]  ms between actions (to watch a run)
 * @param {(action: object) => void} [options.onAction]  where an action acts (a highlight box)
 * @param {(url: string) => void} [options.onNavigate]
 */
export function framePage({ frame, baseURL, timeout = 10_000, signal, delay = () => 0, onAction, onNavigate }) {
	return createPage({ frame, baseURL, timeout, signal, delay, onAction, onNavigate });
}

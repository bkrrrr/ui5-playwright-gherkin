// The extension API: another package (the licensed SAPUI5 one) teaches the steps where its
// controls put what a user sees, without new steps and without a fork. Same rule as here: the DOM
// only. Call it when the package's steps file loads, so it runs in every worker.

import { Areas } from "./find/Areas.js";
import { Kind } from "./find/Kind.js";
import { Waiting } from "./page/Waiting.js";

/**
 * @param {object} extension
 * @param {Record<string, string>} [extension.areas]  <area> name -> CSS selector (`at the "filter bar"`);
 *   a known name gets the selector added (src/vocabulary/area.js PAGE_AREAS)
 * @param {Record<string, string>} [extension.popupAreas]  like areas, but found anywhere in the document
 *   (POPUP_AREAS)
 * @param {Record<string, string[]>} [extension.kinds]  <kind> -> ARIA roles (`the tile "Sales"`);
 *   a known kind gets the roles added (src/vocabulary/kind.js KIND_ROLES)
 * @param {(() => boolean | Promise<boolean>)[]} [extension.busy]  the app keeps the user waiting (true): steps
 *   wait until it no longer does. Runs in the page, so it uses nothing from outside itself, and often: keep it
 *   quick. Pass the same function each time (a second registration of it does nothing)
 * @example extend({ areas: { "filter bar": ".sapUiCompFilterBar" }, kinds: { card: ["article"] } })
 */
export function extend({ areas, popupAreas, kinds, busy } = {}) {
	Areas.add(areas, popupAreas);
	Kind.add(kinds);
	Waiting.addBusy(busy);
}

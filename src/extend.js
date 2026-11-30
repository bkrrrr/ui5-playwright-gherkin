// The extension API: another package (the licensed SAPUI5 one) teaches the steps where its
// controls put what a user sees, without new steps and without a fork. Same rule as here: the DOM
// only. Call it when the package's steps file loads, so it runs in every worker.

import { Areas } from "./find/Areas.js";
import { Kind } from "./find/Kind.js";

/**
 * @param {object} extension
 * @param {Record<string, string>} [extension.areas]  <area> name -> CSS selector (`at the "filter bar"`);
 *   a known name gets the selector added (src/vocabulary/area.js PAGE_AREAS)
 * @param {Record<string, string>} [extension.popupAreas]  like areas, but found anywhere in the document
 *   (POPUP_AREAS)
 * @param {Record<string, string[]>} [extension.kinds]  <kind> -> ARIA roles (`the tile "Sales"`);
 *   a known kind gets the roles added (src/vocabulary/kind.js KIND_ROLES)
 * @example extend({ areas: { "filter bar": ".sapUiCompFilterBar" }, kinds: { card: ["article"] } })
 */
export function extend({ areas, popupAreas, kinds } = {}) {
	Areas.add(areas, popupAreas);
	Kind.add(kinds);
}

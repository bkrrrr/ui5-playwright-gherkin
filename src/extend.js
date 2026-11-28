// The extension API: another package (the licensed SAPUI5 one) teaches the steps where its
// controls put what a user sees, without new steps and without a fork. Same rule as here: the DOM
// only. Call it when the package's steps file loads, so it runs in every worker.

import { Areas } from "./find/Areas.js";
import { ControlKind } from "./find/ControlKind.js";

/**
 * @param {object} extension
 * @param {Record<string, string>} [extension.areas]  area name -> CSS selector (`at the "filter bar"`);
 *   a known name gets the selector added
 * @param {Record<string, string>} [extension.popupAreas]  like areas, but found anywhere in the document
 * @param {Record<string, string[]>} [extension.words]  control word -> ARIA roles (`the tile "Sales"`)
 * @example extend({ areas: { "filter bar": ".sapUiCompFilterBar" } })
 */
export function extend({ areas, popupAreas, words } = {}) {
	Areas.add(areas, popupAreas);
	ControlKind.add(words);
}

// Macro steps from a file: see macros-text.js. This part reads the file (Node).

import { readFileSync } from "node:fs";
import { defineMacroText, parseMacros } from "./macros-text.js";

export { defineMacroText, parseMacros };

/** Registers the macros of `file` (steps/macros.feature) as When steps; checked as they load. */
export function defineMacros(registry, file) {
	return defineMacroText(registry, readFileSync(file, "utf8"), file);
}

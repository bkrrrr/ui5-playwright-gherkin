// Given / When / Then for this package and its users. Every step is also recorded, so the
// step catalog (steps.json) and the generator's step runner know all of them.

import { createBdd } from "playwright-bdd";
import { test } from "./fixtures.js";

const bdd = createBdd(test);

/** @type {{ keyword: string, expression: string, fn: Function }[]} */
export const registry = [];

const recording = (keyword) => (expression, fn) => {
	registry.push({ keyword, expression, fn });
	return bdd[keyword](expression, fn);
};

export const Given = recording("Given");
export const When = recording("When");
export const Then = recording("Then");
export const { Before, After } = bdd;

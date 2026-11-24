// The catalog must explain every step the package defines, and steps.json must be current.
import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { catalog } from "../../src/catalog.js";

test("every step expression is a verb of the grammar or a fixed step", () => {
	const { verbs, fixed, expressions } = catalog();
	const starts = [...verbs, ...fixed].map((v) => v.step.replace(/^(Given|When|Then) /, "").split(/<|"/)[0]);
	const unexplained = expressions.map((e) => e.replace(/^(Given|When|Then) /, "")).filter((e) => !starts.some((s) => e.startsWith(s)));
	expect(unexplained).toEqual([]);
});

test("steps.json is up to date (npm run catalog)", async () => {
	const written = JSON.parse(await readFile(new URL("../../steps.json", import.meta.url), "utf8"));
	expect(written).toEqual(JSON.parse(JSON.stringify(catalog())));
});

// ./runner: this package's steps on sandbox-playwright-gherkin's runner, as hosts run them without Playwright Test
// (the sandbox page, Abnamo). Here against a Playwright page; in a browser the page is ./frame's.
import { expect, test } from "./test.js";
import { formatFeature, isDisabled, runFeatures, setDisabled, stepChecker, world } from "../../src/runner.js";

const SITES = { Products: "fixtures/products.html" };
/** A syntax error: a table whose rows have different numbers of cells. */
const UNEVEN = "Feature: F\n\tScenario: S\n\t\tGiven I open the site \"Products\"\n\t\t\t| a | b |\n\t\t\t| c |\n";

test("a feature runs with the package's steps and a repo's macros against a page", async ({ page, baseURL }) => {
	const macros = "Feature: Macros\n\tScenario: I start a product\n\t\tWhen I press the button \"Add\"\n";
	const features = [{ uri: "features/products.feature", source: `Feature: Products
	Scenario: A new product
		Given I open the site "Products"
		When I start a product
		Then I should see a dialog

	@skipped
	Scenario: Left out by the tags
		Given I open the site "Products"
` }];
	const { result } = runFeatures(features, {
		macros, tags: "not @skipped",
		createWorld: () => world(page, { sites: SITES, baseURL })
	});
	const summary = await result;
	expect(summary.results.map((r) => [r.scenario.name, r.status])).toEqual([["A new product", "passed"]]);
});

test.describe("I should see 2 rows: the title and the rows come independently", () => {
	const list = (number, rows) => `<div class="sapMList"><div role="toolbar"><h2>Products (${number})</h2></div>
		<ul class="sapMListUl" role="list">${rows.map((row) => `<li role="listitem">${row}</li>`).join("")}</ul></div>`;
	const ROWS = ["Monitor", "Notebook"];
	const run = async (page, baseURL) => {
		const features = [{ uri: "f.feature", source: "Feature: F\n\tScenario: S\n\t\tThen I should see 2 rows\n" }];
		const { result } = runFeatures(features, { createWorld: () => world(page, { sites: SITES, baseURL }) });
		return (await result).results[0];
	};
	const later = (page, html) => page.locator("body").evaluate((body, text) => void setTimeout(() => body.innerHTML = text, 700), html);

	for (const [first, before] of [["the title", list(2, [])], ["the rows", list(0, ROWS)], ["the title, over the old rows", list(2, [...ROWS, "Mouse"])]]) {
		test(`${first} first: waits for the other`, async ({ page, baseURL }) => {
			await page.setContent(before);
			await later(page, list(2, ROWS));
			expect((await run(page, baseURL)).status).toBe("passed");
			await expect(page.getByRole("listitem")).toHaveCount(2, { timeout: 1 });
		});
	}

	test("they never agree: fails, and says both numbers", async ({ page, baseURL }) => {
		await page.setContent(list(1, ROWS));
		const scenario = await run(page, baseURL);
		expect(scenario.status).toBe("failed");
		expect(JSON.stringify(scenario)).toContain("says 1, but there are 2 rows");
	});
});

test("a step no sentence says is undefined, and the run says so", async ({ page, baseURL }) => {
	const { result } = runFeatures([{ uri: "f.feature", source: "Feature: F\n\tScenario: S\n\t\tWhen I wave at the screen\n" }], {
		createWorld: () => world(page, { sites: SITES, baseURL })
	});
	const [scenario] = (await result).results;
	expect(scenario.status).toBe("undefined");
});

test("the step checker marks syntax errors and steps no sentence (or a macro) says", () => {
	const check = stepChecker();
	const source = "Feature: F\n\tScenario: S\n\t\tGiven I open the site \"Products\"\n\t\tWhen I start a product\n";
	expect(check(source)).toEqual([{ line: 4, type: "warning", text: "No sentence of the steps says this: a run stops here." }]);
	expect(check(source, "Feature: M\n\tScenario: I start a product\n\t\tWhen I press the button \"Add\"\n")).toEqual([]);
	expect(check(UNEVEN)[0]).toMatchObject({ line: 5, type: "error" });
});

test("features in Cucumber's layout, null while they do not parse", () => {
	expect(formatFeature("Feature: F\nScenario: S\nGiven I open the site \"Products\"\n"))
		.toBe("Feature: F\n\n  Scenario: S\n    Given I open the site \"Products\"\n");
	expect(formatFeature(UNEVEN)).toBeNull();
});

test("@skip on the Feature line disables a feature, and goes again", () => {
	const source = "@smoke\nFeature: F\n\tScenario: S\n";
	const off = setDisabled(source, true);
	expect(off).toBe("@smoke @skip\nFeature: F\n\tScenario: S\n");
	expect(isDisabled(off)).toBe(true);
	expect(setDisabled(off, false)).toBe(source);
});

// a data-table step that fails: the error lists the table's lines, as hosts show it (Abnamo's results in the
// browser and in Node, where no Playwright report has the table)
test("a failed data-table step's error lists the table's lines", async ({ page, baseURL }) => {
	const source = `Feature: F
	Scenario: S
		Given I open the site "Products"
		Then I should see the columns
			| Name | Category | Price |
`;
	const { result } = runFeatures([{ uri: "f.feature", source }], { createWorld: () => world(page, { sites: SITES, baseURL }) });
	const [scenario] = (await result).results;
	const failed = scenario.steps.find((s) => s.status === "failed");
	expect(failed.text).toBe("I should see the columns");
	expect(failed.error.message).toContain("expected:\n| Name | Category | Price |");
});

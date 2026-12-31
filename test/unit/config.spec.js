// defineUi5BddConfig and the step time limit, in a repo of their own: Playwright runs it as a user's.
import { execFile } from "node:child_process";
import { repo } from "./repo.js";
import { expect, test } from "./test.js";

const src = (path) => JSON.stringify(new URL(`../../src/${path}`, import.meta.url).href);
/** Without what this run has left in the environment: its config's settings, and that this is a worker */
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
	!/^(PLAYWRIGHT_BDD|TEST_|UI5_(STEPS|MACROS|REUSE))/.test(name)));
const run = (cwd, ...args) => new Promise((done) => {
	execFile("npx", args, { cwd, env }, (error, stdout, stderr) => done({ code: error?.code ?? 0, out: stdout + stderr }));
});

test("a step over the time limit fails with its time; a tag sets another limit, or none", async () => {
	const dir = repo({
		"package.json": "{ \"type\": \"module\" }",
		"playwright.config.js": `import { defineUi5BddConfig } from ${src("index.js")};
// a second config takes back what the first one set
defineUi5BddConfig({ outputDir: ".other", features: "*.feature", steps: "steps.js", macros: "macros.feature", reuseContext: true });
const testDir = defineUi5BddConfig({ outputDir: ".tests", features: "wait.feature", steps: "steps.js" });
if (process.env.UI5_MACROS || process.env.UI5_REUSE_CONTEXT) throw new Error("left from the first config");
export default { testDir, use: { ui5StepTimeLimit: 100 } };
`,
		"steps.js": `import { When } from ${src("index.js")};
When("I wait {int} ms", ({ ui5 }, ms) => new Promise((done) => { ui5.stepParts = ms > 400 ? 2 : 1; setTimeout(done, ms); }));
`,
		"macros.feature": "Feature: Macros\n",
		"wait.feature": `Feature: Waiting
  Scenario: too long
    When I wait 300 ms

  Scenario: too long for two parts
    When I wait 500 ms

  @ui5StepTimeLimit:5000
  Scenario: slow on purpose
    When I wait 300 ms

  @ui5StepTimeLimit:0
  Scenario: no limit
    When I wait 300 ms
`
	});
	const generated = await run(dir, "bddgen");
	expect(generated.code, generated.out).toBe(0);
	const { out } = await run(dir, "playwright", "test", "--reporter=list");
	expect(out).toContain("2 failed");
	expect(out).toContain("2 passed");
	expect(out).toMatch(/"I wait 300 ms" took \d{3,} ms, over the step time limit of 100 ms \(ui5StepTimeLimit/);
	expect(out).toMatch(/"I wait 500 ms" took \d{3,} ms, over the step time limit of 200 ms \(2 parts of 100 ms\)/);
});

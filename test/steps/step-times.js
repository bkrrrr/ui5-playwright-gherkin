// With UI5_STEP_TIMES=1 every step's time goes into test-results/step-times-<pid>.jsonl:
// own (the time the step time limit counts: page loads and UI5 busy left out) and raw.
// scripts/step-times.js turns them into docs/step-times.md.
import { appendFileSync, mkdirSync } from "node:fs";
import { BeforeStep, AfterStep } from "../../src/registry.js";

if (process.env.UI5_STEP_TIMES) {
	const file = `test-results/step-times-${process.pid}.jsonl`;
	mkdirSync("test-results", { recursive: true });
	const started = new WeakMap();
	BeforeStep(({ ui5 }) => {
		started.set(ui5, { at: Date.now(), appTime: ui5.appTime });
	});
	AfterStep(({ ui5, $step, $testInfo }) => {
		const start = started.get(ui5);
		if (!start) {
			return;
		}
		const raw = Date.now() - start.at;
		appendFileSync(file, JSON.stringify({
			step: $step.title, own: raw - (ui5.appTime - start.appTime), raw, parts: ui5.stepParts,
			retry: $testInfo.retry, file: $testInfo.file.replace(/.*features-gen\//, ""), project: $testInfo.project.name
		}) + "\n");
	});
}

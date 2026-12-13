// Given / When / Then of playwright-bdd for this package's test, for the package's own steps
// (steps/playwright.js) and its users' steps. With ui5StepTimeLimit set, every step is timed.

import { createBdd } from "playwright-bdd";
import { test } from "./fixtures.js";

export const { Given, When, Then, Before, After, BeforeStep, AfterStep } = createBdd(test);

// The step time limit: a step's own time, the app's time not counted (page loads, UI5 busy, the page's own long
// tasks: Ui5Page.appTime), once per part of the step (a macro's lines, a data table's rows: stepParts).
// A step over it fails with its time, so a step that waits for nothing (a timeout run into, a fade
// waited for) shows up in the tests instead of only making them slow. A feature or scenario whose app is
// slow on purpose (a mock backend that answers after 2 s) sets its own: @ui5StepTimeLimit:6000.
const TAG = /^@ui5StepTimeLimit:(\d+)$/;
/** The limit of a scenario: its tag's (the last one, a scenario's comes after its feature's), else the option. */
const limitOf = (tags, option) => {
	const tagged = tags.map((tag) => TAG.exec(tag)).filter(Boolean).at(-1);
	return tagged ? Number(tagged[1]) : option;
};
const started = new WeakMap();
BeforeStep(({ ui5, ui5StepTimeLimit, $tags }) => {
	if (limitOf($tags, ui5StepTimeLimit)) {
		ui5.stepParts = 1;
		started.set(ui5, { at: Date.now(), appTime: ui5.appTime });
	}
});
AfterStep(({ ui5, ui5StepTimeLimit: option, $tags, $step }) => {
	const start = started.get(ui5);
	const ui5StepTimeLimit = limitOf($tags, option);
	if (!ui5StepTimeLimit || !start) {
		return;
	}
	started.delete(ui5);
	const took = Date.now() - start.at - (ui5.appTime - start.appTime);
	const limit = ui5StepTimeLimit * Math.max(1, ui5.stepParts);
	if (took > limit) {
		const parts = ui5.stepParts > 1 ? ` (${ui5.stepParts} parts of ${ui5StepTimeLimit} ms)` : "";
		throw new Error(`"${$step.title}" took ${took} ms, over the step time limit of ${limit} ms${parts} ` +
			`(ui5StepTimeLimit; page loads, UI5 busy and the page's own work, rendering and requests, not counted). ` +
			`A step should not wait for anything a user ` +
			`would not wait for. An app slow on purpose (a mock backend's delay): tag the scenario @ui5StepTimeLimit:<ms>.`);
	}
});

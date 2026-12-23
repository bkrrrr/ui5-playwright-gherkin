// `#step` in Node (the default condition): in a Playwright test, a nested step of the running step, shown in the
// report under it; outside one (Abnamo's own runner runs the steps in Node, not in Playwright Test) there is no
// report to nest in, so the body just runs: test.step() throws there ("can only be called from a test").
import { test } from "@playwright/test";

const inTest = () => {
	try {
		test.info();
		return true;
	} catch {
		return false;
	}
};

/** A nested step of the running step, shown in the report under it (a step's table, its checks). */
export const nestedStep = (title, body) => (inTest() ? test.step(title, body) : body());

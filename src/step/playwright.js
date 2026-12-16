// `#step` in Playwright (the default condition): a nested step of the running step, shown in the report under it.
import { test } from "@playwright/test";

/** A nested step of the running step, shown in the report under it (a step's table, its checks). */
export const nestedStep = (title, body) => test.step(title, body);

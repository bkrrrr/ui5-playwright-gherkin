// `#expect` in the browser (the "browser" condition): the sandbox's expect, the same API as Playwright's
// for what the steps use (poll, toBe, toEqual, toContain, ...), with no Node and no @playwright/test.
export { expect } from "sandbox-playwright-gherkin/dom";

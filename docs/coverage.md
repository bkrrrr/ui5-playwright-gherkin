# Which of your code do the tests run?

```sh
npm install -D monocart-coverage-reports magic-string
npx ui5-playwright-gherkin coverage npm test
```

runs the tests and fails when they run less than 98 % of your lines. `test-results/coverage/index.html` shows which
ones. It counts with V8, in Node and in Chromium, also a file that runs in both. No code is changed for it, and a plain
`npm test` counts nothing.

## Settings

In `package.json`:

```json
"coverage": {
	"code": ["webapp"],
	"not": ["webapp/test"],
	"served": { "/": "webapp" }
}
```

| Setting | |
|---|---|
| `code` | folders with your code, or single files (`.js`, `.mjs`, `.cjs`, `.ts`); a file no test loads counts as not run |
| `not` | folders and files in them that are not to be tested |
| `served` | where the browser gets it: address → folder. A bundle counts for the files it was made of, if it has a source map |
| `lines` | percent of the lines, 98 without it |
| `parts` | folders that must each reach it, in a repository of several packages: `["core", "ui"]` |

A `catch` that nothing can provoke in a test is left out with `/* v8 ignore next */` in front of it.

## In the browser

Your steps say that pages are counted:

```js
import { After, Before } from "ui5-playwright-gherkin";
import { saveCounts, startCounting } from "ui5-playwright-gherkin/coverage";

Before(({ page }) => startCounting(page));
After(({ page }) => saveCounts(page));
```

A test without Gherkin calls the same two around its page. Functions given to `page.evaluate()` count, too.

## Tests in several CI jobs

`coverage --count npm run test:a` counts only. Carry `test-results/coverage/.cache` from job to job; `coverage` without
a command then judges everything that was counted.

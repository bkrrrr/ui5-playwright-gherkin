# ui5-playwright-gherkin

Gherkin steps for SAPUI5/OpenUI5 apps with Playwright (playwright-bdd), driving the UI through the DOM only.
The same step code runs in Playwright (Node) and in the browser on sandbox-playwright-gherkin's DOM page.

## Rules for steps

- DOM only: find controls by ARIA role, accessible name, label, visible text. Never UI5 runtime or test APIs,
  no OPA/QUnit.
- The fewest general steps: one sentence pattern (verb · target · location), every verb with every target and
  location, enough for all demo kit samples.
- One API for own steps and the package's: `src/api.js` (docs/api.md). `src/steps/*.js` import only
  `../api.js` and `#expect` (checked by test/unit/api.spec.js). New needs go into `Ui5Page` methods first.
- Each placeholder (`<target>`, `<location>`, `<kind>`, `<area>`, `<state>`) has `src/vocabulary/<name>.js`
  (data only, constants in UPPER_CASE) and the same key in steps.json.
- Recorded steps must replay: `describe` uses only a name the steps' resolver maps back to exactly that element;
  `countCheck` counts exactly like `Then I should see <n> rows`.

## Entry points

- Browser-safe: `/api`, `/steps/*`, `/page`, `/record`, `/runner`, `/frame`, `/steps.json`. `#expect` resolves
  to the browser expect under the `browser` condition, so consumers need no bundler alias.
- The main entry `.` imports the Playwright fixtures: Node only.

## Commands

```sh
npm run lint
npm run catalog                    # rewrite steps.json from the step definitions
oven run npm run test:steps        # hand-written features against demo kit samples
oven run npm run coverage          # the same; CI wants 98 % of the lines run
oven run npm run test:samples      # generated smoke features over all sap.m samples (sharded in CI)
```

CI publishes to npm on a push to main when the version is new (`prepublishOnly` builds `types/`).

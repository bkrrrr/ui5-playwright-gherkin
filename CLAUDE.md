# ui5-playwright-gherkin

Gherkin (Cucumber) steps for testing SAPUI5/OpenUI5 apps with Playwright (playwright-bdd), driving the
UI through the DOM only. npm: `ui5-playwright-gherkin` (0.3.2 published from CI on
a version bump on `main`; 0.2.0 was never published). GitHub: https://github.com/bkrrrr/ui5-playwright-gherkin (`main`; CI on push).
License: PolyForm Noncommercial 1.0.0.

The same step code runs in Playwright (Node) and on any browser driver with Playwright's API.
`#expect` in package.json `imports` is Playwright's expect; a browser bundle maps `#expect` to its own
expect (an alias in the bundler), and the package that puts things together owns that wiring. This package
never refers to a particular browser driver or sandbox: not in code, dependencies or docs.

Browser-safe entry points (no `@playwright/test`): `/api` (everything for own steps), `/steps/index` (`defineSteps`), `/page`
(`Ui5Page`), `/record` (`describe`, `toSteps`, `countCheck`, `facts`; the OData data for a mock server: `DataCollector`,
`parseMetadata`, `pairBatch`, `mockFiles`, `defaultMockPaths`), `/steps.json`. The
main entry `.` imports the Playwright fixtures: Node only.

## Rules for steps (user preferences)

- DOM only: find controls by ARIA role, accessible name, label, visible text. Never call UI5 runtime
  or test APIs in steps; no OPA/QUnit samples.
- The fewest general steps that cover all demo kit samples of all libraries: one sentence pattern
  (verb · target · location), every verb with every target and location.
- One API for own steps and the package's steps: `src/api.js` (docs/api.md). `src/steps/*.js` import
  only `../api.js` and `#expect` (test/unit/api.spec.js). New step needs go into `Ui5Page` methods first.
- Names follow the placeholders: `<target>`, `<location>`, `<kind>`, `<area>`, `<state>` each have
  `src/vocabulary/<name>.js` (constants in UPPER_CASE, data only) and the same key in steps.json.
- Recorded steps must replay: `describe` only uses a name the steps' own resolver maps to exactly
  that element; `countCheck` counts exactly like `Then I should see <n> rows` (`Table.count`: title
  counter "Products (n)", growing trigger, aria-rowcount, else rendered rows).

## Commands

```sh
npm run lint
npm run test:steps     # hand-written features against demo kit samples
npm run test:samples   # generated smoke features over all sap.m samples (sharded in CI)
npm run catalog        # rewrite steps.json from the step definitions
npm run types          # .d.ts into types/ (needs typescript; runs before npm publish)
```

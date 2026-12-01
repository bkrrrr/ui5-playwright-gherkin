# ui5-playwright-gherkin

Gherkin (Cucumber) steps for testing SAPUI5/OpenUI5 apps with Playwright (playwright-bdd), driving the
UI through the DOM only. npm: `ui5-playwright-gherkin` (0.1.0 published; 0.3.0 prepared, not yet
published; 0.2.0 was never published). GitHub: https://github.com/bkrrrr/ui5-playwright-gherkin (`main`; CI on push).
License: PolyForm Noncommercial 1.0.0.

## The three packages

| Package | Role | Repo folder |
|---|---|---|
| `sandbox-playwright-gherkin` | generic Gherkin runner + Playwright-style DOM driver for the browser | `../sandbox-playwright-gherkin` |
| `ui5-playwright-gherkin` (this) | the steps and `Ui5Page`, against a Playwright-style `page` | here |
| `ui5-playwright-gherkin-sandbox` | the browser UI (editor, builder, recorder, results) wiring both; live demo https://bkrrrr.github.io/ui5-playwright-gherkin-sandbox/ | `../ui5-playwright-gherkin-sandbox` |

The same step code runs in Playwright (Node) and on sandbox-playwright-gherkin's driver (browser), where the
bundle aliases `#expect`:
`#expect` in package.json `imports` is Playwright's expect. This package does not import sandbox-playwright-gherkin
at all: a browser bundle maps `#expect` to its own expect (an alias in the bundler), and the package that puts
things together owns that wiring.

Browser-safe entry points (no `@playwright/test`): `/api` (everything for own steps), `/steps/index` (`defineSteps`), `/page`
(`Ui5Page`), `/record` (`describe`, `toSteps`, `countCheck`, `facts`), `/steps.json`. The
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

## Releasing

The user publishes with `npm publish` (2FA in the browser); never `npm stage publish`. Order:
sandbox-playwright-gherkin, this, then ui5-playwright-gherkin-sandbox. 0.3.0 (0.1.1 and 0.2.0 were
never published) adds:
- the API for own steps (`src/api.js`, export `./api`, docs/api.md): `ui5.locate`, `findControl`,
  `findText`, `findField`, `findNth`, `findArea`, `count`, `stateOf`, `valueOf`, `table`; the package's
  steps use only it;
- `src/vocabulary/` (one file per placeholder) and new names: `Kind` (was ControlKind), `KindWithText`,
  `KindAtPosition`, `AnyWithText`, `AnyOfKind`, `InScope`, `InRowAt`, `InRowContaining`, `TargetReference`
  (`find`, `findField` instead of `resolve({ input })`), `Finder.findOne/findAll/asPartialMatch/isAnyVisible`,
  `extend({ kinds })` (was words), steps.json `kinds` (was words);
- JSDoc types throughout, jsconfig.json, `.d.ts` on publish;
- `countCheck` (`src/record/count.js`, used by `Recorder.js` and the sandbox);
- remembered values (`I remember the value/ID of … as "name"`, `$name` in any step);
- `I go back` and `I navigate to the site`;
- journeys (`@journey @mode:serial`, shared page with `reuseContext`);
- fixes found against the Abnamo test environment: column headers a user sees, busy pages behind
  dialogs, display fields next to labels, partial matches and brief ambiguity waited out, SmartTable
  row counts.
- the extension API (`extend`: areas and control words, used by @abnamo/ui5-playwright-gherkin-sapui5),
  the `filter bar` area (sap.ui.mdc), and fixes from the feature showcase and the analytical list
  page: a key after writing goes to the field written, sap.ui.table group headers (aria-hidden) are
  seen, "the 1. row" means a table row before a filter token, select picks from a dropdown value help;
- `Given I am logged in as "<role>"` (`ui5Users`); inputs that share one label are one field (amount
  and currency: the step means the amount); display fields next to description-list terms; values
  compared as a user reads them (no-break spaces);
- macro steps: `defineUi5BddConfig({ macros })`, a macros.feature of sentences made of core steps.

## Open (as of 2026-11-28)

- Publish 0.2.0, then the sandbox releases on top of it.
- Roadmap (Abnamo spec): an extension API for a private SAPUI5 package (target resolvers, counting
  strategies like `Table.count`, steps for `steps.json`, recorder naming hooks). New work goes on a branch.

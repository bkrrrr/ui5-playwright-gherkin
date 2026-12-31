# ui5-playwright-gherkin

Gherkin (Cucumber) steps for testing SAPUI5 / OpenUI5 apps with [Playwright](https://playwright.dev),
built on [playwright-bdd](https://github.com/vitalets/playwright-bdd).

```gherkin
Feature: Orders

	Scenario: Delete an order
		Given I open the site "Orders"
		When I press the button "Delete" in the row "4711"
		And I press "OK" at the "dialog"
		Then I should see the text "Order deleted" at the "message toast"
		And I should not see the row "4711"
```

- **One pattern, few words.** Steps are *verb · target · location*, and every combination works: easy to
  learn for testers, easy to write for an AI. The kind names the control as a user sees it
  ("button", "row", "tab"), not the UI5 class; `I press "Save"` presses anything with that text.
- **Areas.** Each step can be narrowed to a part of the page: `at the "page footer"`, `at the "dialog"`,
  `at the "table toolbar"`, or any region by its title: `at the "Shipping address"`. Areas know
  sap.m.Page, sap.f.DynamicPage, sap.uxap.ObjectPageLayout and sap.tnt.ToolPage.
- **DOM only.** Steps find controls the way a user does: by ARIA role, accessible name, label and visible text.
  The package never calls into UI5 (no `sap.ui.getCore()`, no RecordReplay, no OPA), so tests exercise
  what is rendered. UI5's CSS classes are used only to name page areas and looks (`sapMBtnEmphasized`).
- **Never guesses.** An action on a target that matches several elements equally well (two "Delete"
  buttons) fails and says how to pick one. A target that is not found lists what is visible, closest first:
  `button "Sve" not found. Visible buttons: "Save", "Send", "Cancel"`.
- **Waits for UI5.** After opening a site and after every action, steps wait until UI5 shows no busy
  indicator, popups have opened and running animations (sliding columns) have ended. A dialog that
  comes later (after a backend call, loaded on first use) is waited for by the step that names it:
  `at the "dialog"` takes a dialog only once it has opened. No waits in features.

## Setup

```sh
npm i -D ui5-playwright-gherkin @playwright/test playwright-bdd
```

`playwright.config.js`:

```js
import { defineConfig } from "@playwright/test";
import { defineUi5BddConfig } from "ui5-playwright-gherkin";

const testDir = defineUi5BddConfig({
	features: "features/**/*.feature",
	steps: "steps/*.js" // your own steps, optional
});

export default defineConfig({
	testDir,
	use: {
		baseURL: "http://localhost:8080/",
		// steps match visible texts: fix the app's language (adds sap-language) and the browser's
		ui5Language: "EN",
		locale: "en-US",
		// recommended: UI5 without animations (adds sap-ui-animation-mode=none), see "Fast steps"
		ui5AnimationMode: "none",
		// names for `Given I open the site "..."`; {0}, {1} are the step's parameters
		ui5Sites: {
			"Orders": "index.html#/orders",
			"Order": "index.html#/orders/{0}/{1}",
			"*": "index.html#/{name}" // any other name
		}
	}
});
```

Run with `npx bddgen && npx playwright test`.

**Fast steps.** After every action a step waits until UI5 is done: not busy, popups opened, animations
ended. With UI5's animations on, that is a fade for every dialog, popover and Select list (on a phone a
Select's list is a dialog of its own). Run tests without them:

- `ui5AnimationMode: "none"` adds `sap-ui-animation-mode=none` to every site a step opens (a URL that
  already says it keeps its own). UI5 then shows and closes popups at once; what a user can do is the same.
- In an app or launchpad you start yourself: `?sap-ui-animation-mode=none`, or
  `data-sap-ui-animation-mode="none"` on the bootstrap script.
- Fades are never waited for, only animations that move or resize something (a column that slides): UI5
  fades some content in even with animations off (NumericContent), and a fade stands in nobody's way.

`ui5StepTimeLimit: 1000` (ms) makes a slower step fail with its time. The app's time is not counted:
page loads (a site opened, a reload, a link to another page, back) and new layouts (a window resized),
UI5 showing itself busy, popups opening or closing (UI5 blocks keys meanwhile) and animations that move
something, and the page's own work: its main thread blocked by long tasks (UI5 rendering a list; Chromium only) or waiting
for its requests (code loaded on first use, data). So a step's time is the same on a loaded machine as
on an idle one. This repository's tests use it, so a step that waits for nothing (a timeout run into, a
fade waited for) shows up as a failure rather than as slow tests. A scenario or feature whose app is
slow on purpose (a timer) sets its own limit with a tag: `@ui5StepTimeLimit:6000`.

`UI5_DEBUG=load` (an environment variable; off by default) logs each page load and its time on stderr
(`[ui5:load] … in 612 ms`), and a load that fails says what it still waited for: `Still loading:
https://…/sap-ui-core.js (31 s)`. Topics are comma-separated, `*` turns on all.

`defineUi5BddConfig({ reuseContext: true })` lets the tests of a worker share one browser context: each
test still opens its own page with a full page load, but the browser keeps UI5's files in its cache.
Cookies, localStorage and sessionStorage are cleared after each test. It pays off when UI5 comes over
the network, as in end-to-end tests against a real system; served from localhost, starting UI5 on each
page load is the cost and the cache saves little. Other state (IndexedDB, service workers) is not cleared.

**Journeys** (needs `reuseContext`): the scenarios of a feature tagged `@journey @mode:serial` are steps
of one process. They run in order in the same page with the same cookies, storage and remembered values;
after the first, each starts with `Given I navigate to the site "…"` and goes on where the one before
ended. `@mode:serial` (playwright-bdd) skips the rest after a failure and retries them together.

**Against a mock server.** `ui5MockTenant: true` opens every site with a `sap-client` of the test's own
(a new one on a retry; the scenarios of a `@journey` share one). SAP's UI5 tooling mock server
(`@sap-ux/ui5-middleware-fe-mockserver`) keeps a copy of its data per `sap-client`, so a scenario that
accepts an order or deletes a row never changes what the next one sees, and the tests can run in any order.
UI5 passes the parameter on to the app's OData services by itself. Data for the mock server can be
recorded: see "Recording the data".

**Your own steps.** When no step says what you need, write one with the API the package's own steps
are made of (they use nothing else). The full guide is [docs/api.md](docs/api.md).

```js
import { expect } from "@playwright/test";
import { When, Then, defineSentence } from "ui5-playwright-gherkin";

// a plain step: find like a user, then act
When("I log in as {string}", async ({ ui5 }, user) => {
	await ui5.write(await ui5.findField("User", { editable: true }), user);
	await ui5.press(await ui5.findControl("button", "Log On", { strict: true }));
});

// a sentence that takes every <target> and <location>, like the package's own steps
defineSentence(Then, "I expect that <target> is required", async ({ ui5 }, target) => {
	const field = await target.findField({ strict: true });
	expect(await ui5.stateOf(field).aria("required")).toBe("true");
});

// or write the target as in a step
When("I open the details of {string}", async ({ ui5 }, id) => {
	await ui5.press(await ui5.locate(`the link "Details" in the row "${id}"`).find({ strict: true }));
});
```

| | |
|---|---|
| `ui5.locate(text)` | a target and location from step text: `ui5.locate('the button "Save" at the "dialog"')` |
| `ui5.findControl(kind, text, options)` · `findText` · `findField` · `findNth` · `findArea` | find what a user means; options `at`, `inRow`, `strict`, `timeout`, `editable` |
| `ui5.press` · `write` · `select` · `hover` · `type` · `pressKey` · `open` · `navigate` · `goBack` · `lookAt` | act like a user, then wait for UI5 |
| `ui5.stateOf(element).is(state)` · `valueOf` · `count` · `table` | read what a user sees |
| `defineSentence(Keyword, sentence, fn, options)` | one sentence with `<target>` or `<location>` becomes a step for every target and location |
| `TargetReference` | what a sentence gets for `<target>`: `find()`, `findField()`, `isVisible()`, `root()` |
| `KIND_ROLES`, `PAGE_AREAS`, `STATES`, `TARGETS`, `LOCATIONS` … | every constant a step can name, one file per placeholder in [src/vocabulary/](src/vocabulary/) |
| `Kind`, `Field`, `Areas`, `Finder`, `Table`, `ElementState` | the finders underneath, for special cases |

The sources carry JSDoc types: VS Code shows parameters and docs as you type, with no setup. The
published package also ships `.d.ts` files for TypeScript projects.

**Macro steps.** A repo's own sentences, made of core steps, without code: a
`macros.feature` whose scenario names are the new sentences (`"<name>"` is a parameter):

```gherkin
Feature: Our sentences

	Scenario: I record a travel "<description>"
		When I press the button "Create"
		And I write "070001" into "Agency"
		And I write "<description>" into "Description"
		And I press the button "Create" at the "page footer"
```

`defineUi5BddConfig({ ..., macros: "steps/macros.feature" })` registers them; then
`When I record a travel "Trip to Rome"` works in any scenario. Every line must be a core step (checked
when the file loads, with file and line); remembered values (`$name`) work; data tables don't.

**Extending.** A package for other UI libraries (such as the licensed SAPUI5 one) adds where its
controls put what a user sees, with no new steps and no fork. Call `extend` from a steps file, so
it runs in every worker:

```js
import { extend } from "ui5-playwright-gherkin";

extend({
	areas: { "filter bar": ".sapUiCompFilterBar" },   // a known area gets more controls; a new name is a new area
	popupAreas: {},                                    // the same for popups, found anywhere in the document
	busy: [],                                          // functions run in the page: steps wait while one returns true
	kinds: { tile: ["link", "article"] }               // <kind>s and the ARIA roles they stand for
});
```

## In the browser

The steps and classes have browser-safe entry points (no `@playwright/test`, no Node), so the same
steps can run in the browser on any Cucumber and any page object with Playwright's `Page`/`Locator`
API. Register them with `defineSteps`, and give each scenario a world with a `Ui5Page` on that page,
as the `ui5` fixture does in Playwright:

```js
import { defineSteps } from "ui5-playwright-gherkin/steps/index";
import { Ui5Page } from "ui5-playwright-gherkin/page";

defineSteps({ Given, When, Then });                 // your Cucumber's
const world = { page, ui5: new Ui5Page(page, { sites: { Orders: "index.html#/orders" } }) };
```

The steps and classes import `expect` as `#expect` (package.json `imports`): Playwright's in Node, and
[sandbox-playwright-gherkin](https://github.com/bkrrrr/sandbox-playwright-gherkin)'s under the `browser`
condition, so a bundler that resolves for the browser needs no alias.

**A run without Playwright Test** (`ui5-playwright-gherkin/runner`, Node and browser): feature files run
with these steps (and a repo's macros) on sandbox-playwright-gherkin's runner, against any page with
Playwright's API. In a browser, `ui5-playwright-gherkin/frame` gives that page over a same-origin frame.

```js
import { runFeatures, world } from "ui5-playwright-gherkin/runner";
import { framePage } from "ui5-playwright-gherkin/frame";

const page = framePage({ frame: document.querySelector("iframe"), baseURL: location.href });
const { result } = runFeatures([{ uri: "features/orders.feature", source }], {
	macros, tags: "not @skip", createWorld: () => world(page, { sites: { Orders: "index.html#/orders" } })
});
console.log((await result).results.map((r) => `${r.scenario.name}: ${r.status}`));
```

It also has what an editor needs: `stepChecker()` (syntax errors, steps no sentence says), `formatFeature`
(Cucumber's layout) and `isDisabled`/`setDisabled` (the `@skip` tag).

## Recording

`ui5-playwright-gherkin/record` names elements the way the steps do, for recorders (a browser
playground, a CLI): only from what a user sees (role, accessible name, label, text), never from UI5.

```js
import { countCheck, describe, toSteps } from "ui5-playwright-gherkin/record";

const { text } = await describe(ui5, element);                 // 'the button "Delete" in the row "Monitor"'
const { text: field } = await describe(ui5, input, { input: true }); // '"Name"' (by its label)
await countCheck(ui5, element);  // in or at a table: 'Then I should see 2 rows' (what the table reports), else null
toSteps([{ kind: "press", target: text, role: "button" }, { kind: "write", field, value: "Tablet" }]);
```

`describe` tries names shortest first (`the button "Save"`, `"Save"`, then with an area, a region's
title or the row) and keeps the first that the steps' own resolver maps to exactly this element,
strictly; only when no name is unique it uses a position. So a recorded step replays. `toSteps`
merges what belongs together (opening a select box and picking an option is one `I select`) and
writes Given/When/Then/And. `countCheck` counts like the step does: the counter in the title
("Products (2)"), the growing trigger, `aria-rowcount`, else the rendered rows, so it holds for
tables that load or render only part of their rows. `test/unit/record.spec.js` checks the round trip on demo kit samples.

### Recording from the command line (early preview)

```sh
npx ui5-playwright-gherkin record http://localhost:8080/index.html --out features/recorded.feature
```

Opens the app in a browser window (Playwright's Chromium; `--browser firefox|webkit`). Click and
type as usual: each click is held back, named, and then done by the recorder the way the step does
it, so what is recorded replays. Right-click anything for checks (`I should see ...`, a field's
value, checked/selected/disabled). Close the window or press Ctrl+C: the scenario is printed, and
added to the `--out` file. In code, `Recorder` (from `ui5-playwright-gherkin/record`) does the same
on any Playwright page.

Preview limits: the app's main frame only (not inside iframes),
one tab, Enter and Escape as the only recorded keys. Password fields are never recorded: log in
in the window, then remove the login steps (or log in through your test setup).

### Recording the data (for a mock server)

`record ... --data webapp` also records the OData data the app reads (V2 and V4, `$batch` included) and
writes it where SAP's UI5 tooling mock server reads it: per OData data source of the app's manifest, its
`metadata.xml` (the manifest's `localUri`, else `localService/<dataSource>/`) and `data/<EntitySet>.json`,
an array of rows. So the scenario you recorded runs against `ui5 serve --config ui5-mock.yaml` too, with
no backend (with `ui5MockTenant`, every test on a copy of its own).

- **The state before the recording.** The first value read of a field wins, and entities that first show
  up in the answer to a change (a create, an action) are left out: the scenario makes them itself. A
  travel accepted while recording is still open in the data. Fields first read after an entity was
  changed are kept and reported, since their value may already be the changed one.
- **Drafts** (V4): only active entities are written, with `HasDraftEntity: false`; the mock server makes
  its own drafts.
- **Actions.** The mock server cannot know what an app's own action or function import does. The
  recorder compares the entity before the call with how it reads afterwards, and writes the fields the
  action set (to the same value each time) as an `executeAction` into `<EntitySet>.js` (or
  `EntityContainer.js` for unbound ones), next to the data: `acceptTravel` sets `StatusName` to
  "Accepted". Such a file is written only when there is none: edit it freely.
- **Files that exist** are merged, and the latest recording wins: recorded values replace the ones there, new
  rows and fields are added, and what the recording did not read stays. A `metadata.xml` that differs from the
  service's is replaced and reported.
- V2 dates become ISO (`/Date(1765411200000)/` → `2025-12-11T00:00:00`), as the mock server's files have them.

In code: `new Recorder(page, { data: true })` and `await recorder.data()`, or `ODataRecorder` on its own;
`mockFiles(service, { metadataPath, dataPath, read })` turns a recorded service into files (path →
content) without touching a file system; `DataCollector` takes manifests and exchanges from anywhere
(a browser tab too). All from `ui5-playwright-gherkin/record`; the data recorder itself is
[ui5-odata-vault](https://github.com/bkrrrr/ui5-odata-vault).

Recorded data is whatever the system showed you: check it for personal data before you commit it.

## Steps

One pattern covers almost everything: **verb · target · location**.

```gherkin
When I press the button "Save" at the "page footer"
#    verb    target              location
```

Every verb works with every target and every location.

| Targets | |
|---|---|
| `the <kind> "<text>"` | a control of a kind with that text or label: `the button "Save"`, `the tab "Items"`, `the row "HT-1000"` |
| `the <n>. <kind>` | by position: `the 2. row`, `the 1. input`, `the 3. button` |
| `"<text>"` | anything with that text or label: `"Save"`, `"Email"` |
| `a <kind>` / `an <kind>` | any of a kind (only with *see* / *not see*): `a dialog`, `an option` |

| Locations | |
|---|---|
| *(none)* | the open dialog or popover, else the area looked at, else the page |
| `at the "<area>"` | `page header`, `page title`, `page footer`, `page content`, `navigation`, `toolbar`, `table toolbar`, `filter bar`, `tab bar`, `table`, `list`, `form`, `dialog`, `popover`, `message toast`, `message popover`, `view`, `page`, or any region by its title: `at the "Shipping address"` |
| `in the <n>. row` | inside a row of the table or list |
| `in the row "<text>"` | inside the row that contains the text |

| Verbs | |
|---|---|
| `When I press <target>` | click |
| `When I hover over <target>` | |
| `When I write "<value>" into <target>` | input by label, accessible name, placeholder, or position (`into the 2. input`) |
| `When I select "<value>" in <target>` | Select, ComboBox, MultiComboBox, a field with a dropdown value help (Fiori elements V4) |
| `Then I should see <target>` | |
| `Then I should not see <target>` | |
| `Then I expect that <target> is "<state>"` | see states below |
| `Then the value of <target> is "<value>"` | an input's value, a Select's shown text, or a display field's text (next to its label) |
| `When I remember the value of <target> as "<name>"` | keeps the value for later steps: `$name` in any text |
| `When I remember the ID of <target> as "<name>"` | of "Description (ID)", as Fiori elements shows keys, only the ID |

A few steps outside the pattern:

| Step | |
|---|---|
| `Given I open the site "<name>"` | a name from `ui5Sites`, or a URL/path |
| `Given I open the site "<name>" with the parameters: "a", "b"` | fills `{0}`, `{1}` of the site's URL |
| `Given I am logged in as "<role>"` | the test user of a role from `ui5Users` (`{ employee: { username, password } }`): sent with every request to the app's host (basic auth, as test systems use); comes before `I open the site` |
| `Given I navigate to the site "<name>"` | goes there without starting over: stays when it is shown, changes only the `#hash` when the page is loaded (the launchpad switches apps) |
| `Given I use a "phone"` | window size: `phone`, `tablet`, `desktop` |
| `When I go back` | the browser's back button (in the launchpad: the app before) |
| `When I write "<text>"` | types into the focused field, keeps the focus (suggestions, search) |
| `When I press "<key>" key` | `Enter`, `Escape`, `Tab`, `ArrowDown`, `Control+A` … |
| `When I look at the "<area>"` / `When I look at the whole page` | following steps look only at that area |
| `Then I should see <n> <kinds>` (+ location) | counts: `I should see 3 buttons at the "toolbar"`; rows count what the table reports: the counter in its title ("Products (123)"), the growing trigger ("More [ 20 / 123 ]") or `aria-rowcount` (sap.ui.table renders only the visible rows), else the rendered rows |
| `Then I should see rows` (+ `at the "<area>"`) | rows like these exist, cells by column header, see below |
| `Then I should see the columns` (+ `at the "<area>"`) | visible column headers in order; with a first column `phone`/`tablet`/`desktop`, each row is checked at that window size |
| `Then the URL should contain "<text>"` | |
| `Then no errors occurred` | no uncaught JavaScript error since the site was opened |
| `When I debug` | opens the Playwright inspector |

```gherkin
Then I should see rows
	| Product           | Price  | $highlight |
	| Notebook Basic 15 | 956.00 | Success    |
```

**Remembered values:** `$name` in any text of a later step is the value remembered as `"name"` in the
same scenario (or journey). A name nothing was remembered as fails the step.

```gherkin
When I remember the ID of "Travel" as "travel"
And I open the site "Approve Travels"
And I write "$travel" into "Travel"
And I press the button "Go"
And I press the row "$travel"
```

Each line must match some row, wherever it is: by column header, the cell contains the text; empty
cells are not checked. Add `$row` (1-based) to pin a line to that row; `$highlight` is the row's highlight.

```gherkin
Then I should see the columns
	| Desktop | Product | Supplier | Price |
	| Phone   | Product | Price    |       |
```

**States:** `enabled`, `disabled`, `visible`, `hidden`, `checked`, `unchecked`, `on`, `off`, `selected`,
`not selected`, `pressed`, `expanded`, `collapsed`, `focused`, `editable`, `read only`; value states
`Error`, `Warning`, `Success`, `Information`; any other word is a UI5 look, e.g. `emphasized`.

**Kinds:** `button`, `link`, `tab`, `checkbox`, `radio`, `switch`, `input`/`field`, `select`, `combobox`,
`searchbox`, `slider`, `row`/`item`, `option`, `menuitem`, `cell`, `node`, `title`/`heading`, `dialog`,
`popover`, `image`, `icon`, `tile`, `avatar`, `step`, `toolbar`, `list`, `table`; `text`, `label`,
`message` mean any visible text. Any other word is tried as an ARIA role.

Each placeholder (`<target>`, `<location>`, `<kind>`, `<area>`, `<state>`) has a file of the same name in
[src/vocabulary/](src/vocabulary/) with its constants, and the same key in `steps.json`.

### For testers and AI assistants

[`steps.json`](steps.json) has the whole grammar as data: rules, verbs, targets, locations, kinds, states,
areas and every step expression. Give it to an AI assistant together with what the app shows, and it
can write valid features. It is written by `npm run catalog`; a unit test fails when it is out of date.

Writing good steps:

- Name what a user sees: `the button "Save"`, not ids or UI5 class names.
- Prefer a location over a position: `in the row "HT-1000"` survives sorting, `in the 2. row` does not.
- Check the outcome of each action: after `I press the checkbox "Express"`, `I expect that the checkbox "Express" is "checked"`.
- Do not wait: steps wait for UI5 themselves.

### Recipes

| To | Write |
|---|---|
| search | `When I press the searchbox "Search"` · `And I write "Notebook"` · `And I press "Enter" key` |
| check a message toast | `Then I should see the text "Saved" at the "message toast"` |
| check a dialog's title | `Then I should see the title "Confirm" at the "dialog"` |
| close a dialog | `When I press "Escape" key` · `Then I should not see a dialog` |
| sort in a view settings dialog | `When I press "Descending" at the "dialog"` · `And I press "Price" at the "dialog"` · `And I press "OK" at the "dialog"` |
| pick a suggestion | `When I press the textbox "Product"` · `And I write "Note"` · `And I press the option "Notebook Basic 15"` |
| a cell's link | `When I press the link "Details" in the row "HT-1000"` |
| find what you created, in another app | `When I remember the ID of "Travel" as "travel"` · `And I open the site "Approve Travels"` · `And I write "$travel" into "Travel"` · `And I press the button "Go"` · `And I press the row "$travel"` |

## Code coverage

`npx ui5-playwright-gherkin coverage npm test` runs your tests and says which of your app's code they run:
[docs/coverage.md](docs/coverage.md).

## Limitations

- **What a user cannot see, steps cannot reach.** No access to models, feature toggles or controller state:
  set those up through the app's URL parameters or backend, or write your own step.
- **Texts depend on the language.** Pin it (`ui5Language`, `locale`); tests written in one language fail in another.
- **Virtualized tables** (sap.ui.table) render only the visible rows: counts use what the table reports,
  but `the 50. row` exists only after scrolling there.
- **Tested on OpenUI5.** SAPUI5-only libraries (sap.suite, sap.viz …) follow the same ARIA patterns but have
  no sample tests here.

## This repository's tests

The package is tested against every sample of the OpenUI5 demo kit, all libraries (sap.m, sap.f, sap.uxap,
sap.ui.layout, sap.ui.table, sap.ui.unified, sap.tnt, sap.ui.core, sap.ui.mdc, …), UI5 1.154.0. The samples
come from [the OpenUI5 repository](https://github.com/UI5/openui5), listed in `test/samples.json`.

- `test/host/` hosts one sample per page, like the demo kit does: `sample.html?id=Button` (sap.m) or
  `sample.html?id=sap.f/DynamicPageFreeStyle`. Its small server proxies `resources/` and `test-resources/`
  to the OpenUI5 SDK and caches them in `.ui5-cache/`.
- `test/features/steps/` hand-written features using every step.
- Every step runs under a time limit of 1 s (`ui5StepTimeLimit`, the app's time not counted), without
  UI5's animations. `test/features/steps/timing.feature` (tag `@animated`) holds what once made steps
  wait seconds for nothing; the project `animated` runs it again with UI5's animations on.
- `test/features/samples/<library>/` one generated feature per sample (tag `@smoke`), made from what the
  sample shows: titles, buttons per page area, links, tabs, inputs, rows, disabled and read-only controls,
  then up to three interactions with their outcome: a check box flipped, a tab or row selected, a written
  or selected value arrived, a dialog or popover opened and closes on Escape. The generator runs every
  step with the package's real step functions before writing it, and re-checks what a sample shows in a
  second page load, so a feature only contains steps that passed. Regenerate with `npm run features:samples`
  (`WORKERS=n` sets the parallel browsers).
  - Samples with nothing a user can interact with get no feature: `skipped` in `test/samples.json`.
  - Interactions that make the sample itself throw are left out: `sampleErrors` in `test/samples.json`.
  - Samples that do not load at this UI5 version (broken in the SDK) are listed with their error: `notLoading`.
  - Samples of UI5's own test tools (OPA, QUnit, test recorder, support assistant) are another testing
    approach, not apps, and are skipped.
- `test/unit/` tests of what Gherkin cannot express: ambiguous and missing targets fail with helpful
  messages, row counts of tables that render only part of their rows, and that `steps.json` is complete.

```sh
npm test               # everything
npm run test:steps     # hand-written features and unit tests
npm run test:samples   # generated sample smoke features
npm run serve          # the sample host on http://localhost:8765/sample.html?id=Button
```

CI (`.github/workflows/ci.yml`) lints, checks that every feature step has a definition, runs the step
features and unit tests, and runs the sample features in six shards.

## License

[PolyForm Noncommercial 1.0.0](LICENSE.md): free to use, change and share for any noncommercial purpose:
personal use, hobby projects, research, education, charities and public bodies.

**Commercial use needs a separate license from the author.** Using the package at or for a company, in a
paid product or in paid services counts as commercial. Ask the author for a commercial license.

Not affiliated with or endorsed by SAP. SAP, SAPUI5 and OpenUI5 are trademarks of SAP SE.

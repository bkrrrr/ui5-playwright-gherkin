# ui5-playwright-gherkin

Gherkin (Cucumber) steps for testing SAPUI5 / OpenUI5 apps with [Playwright](https://playwright.dev),
built on [playwright-bdd](https://github.com/vitalets/playwright-bdd).

```gherkin
Feature: Orders

	Scenario: Delete an order
		Given I open the site "Orders"
		When I press the button "Delete" in the row containing "4711"
		And I press the button "OK" at the "dialog"
		Then I should see a message toast with the text "Order deleted"
		And I should not see a row containing "4711"
```

- **Few, general steps.** "press the button", "press the link", "press the tab": the word names the kind of
  control, not the UI5 class. `I press "Save"` presses anything with that text.
- **Areas.** Each step can be narrowed to a part of the page: `at the "page footer"`, `at the "dialog"`,
  `at the "table toolbar"`, or any region by its title: `at the "Shipping address"`.
- **DOM only.** Steps find controls the way a user does: by ARIA role, accessible name, label and visible text.
  The package never calls into UI5 (no `sap.ui.getCore()`, no RecordReplay, no OPA), so tests exercise
  what is rendered. UI5's CSS classes are used only to name page areas and looks (`sapMBtnEmphasized`).
- **Waits for UI5.** After opening a site and after every press, steps wait until UI5 shows no busy indicator.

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

Your own steps use the same fixtures:

```js
import { When } from "ui5-playwright-gherkin";

When("I log in as {string}", async ({ ui5, page }, user) => {
	const scope = await ui5.scope(); // the open dialog, the area looked at, or the page
	// ...
});
```

## Steps

`{word}` is the kind of control, `"…"` its text or label. Steps that name a control also come with
` at the "<area>"`.

### Given

| Step | |
|---|---|
| `I open the site "Orders"` | name from `ui5Sites`, or a URL/path |
| `I open the site "Order" with the parameters: "4711", "items"` | fills `{0}`, `{1}` of the site's URL |
| `I use a "phone"` | window size: `phone`, `tablet`, `desktop` (option `ui5DeviceSizes`) |

### When

| Step | Example |
|---|---|
| `I press the {word} "…"` | `I press the button "Save"`, `I press the tab "Items"`, `I press the checkbox "Express"` |
| `I press the {word} "…" at the "…"` | `I press the button "OK" at the "dialog"` |
| `I press the {word} "…" in the {int}. row` | `I press the button "Edit" in the 2. row` |
| `I press the {word} "…" in the row containing "…"` | `I press the link "Details" in the row containing "HT-1000"` |
| `I press the {word} in column "…" of the row containing "…"` | `I press the link in column "Supplier" of the row containing "HT-1000"` |
| `I press the {int}. {word}` | `I press the 2. row`, `I press the 1. item at the "message popover"` |
| `I press the row containing "…"` | |
| `I press "…"` | anything with that text: button, link, tab, item, label … |
| `I press "…" key` | Playwright key names: `Enter`, `Escape`, `Tab`, `ArrowDown`, `Control+A` |
| `I hover over the {word} "…"` | |
| `I write into "…": "…"` | input found by label, accessible name or placeholder |
| `I write into "…" at the "…": "…"` | |
| `I type "…"` | into the focused field |
| `I search "…"` | the search field in view, then Enter |
| `I select "…" in "…"` | Select, ComboBox, MultiComboBox |
| `I sort by "…" in "…" order` | in an open sort/group dialog; also `group by`, `filter by` |
| `I look at the "…"` | following steps look only at that area |
| `I look at the whole page` | |
| `I debug` | opens the Playwright inspector |

### Then

| Step | Example |
|---|---|
| `I should see the {word} "…"` | `I should see the text "Saved"`, `I should see the title "Products"` |
| `I should not see the {word} "…"` | |
| `I should see the page title "…"` | |
| `I expect that the {word} "…" is "…"` | states: `enabled`, `disabled`, `visible`, `hidden`, `checked`, `unchecked`, `on`, `off`, `selected`, `not selected`, `pressed`, `expanded`, `collapsed`, `focused`, `editable`, `read only`; any other word is a UI5 look, e.g. `emphasized` |
| `I expect that the {int}. {word} is "…"` | `I expect that the 2. row is "selected"` |
| `the pressed {word} is "…"` | state of the control the last step acted on |
| `the value of "…" is "…"` | |
| `the value-state of "…" is "…"` | `None`, `Error`, `Warning`, `Success`, `Information` |
| `a dialog with the title "…" is open` | also `popover` |
| `a popover with the content "…" is open` | also `dialog` |
| `no dialog is open` | also `popover` |
| `I should see a message toast` | |
| `I should see a message toast with the text "…"` | |
| `I see a table with {int} rows` | data rows, without header rows |
| `I see a list with {int} items` | |
| `the {int}. row contains "…"` | |
| `I should see a row containing "…"` | |
| `some table rows should be` | data table, see below |
| `the URL should contain "…"` | |
| `no errors occurred` | no uncaught JavaScript error since the site was opened |

```gherkin
Then some table rows should be
	| $row | Product           | Price  | $highlight |
	| 1    | Notebook Basic 15 | 956.00 | Success    |
```

Columns are found by their header text; `$row` is 1-based, `$highlight` is the row's highlight.

### Words for controls

`button`, `link`, `tab`, `checkbox`, `radio`, `switch`, `input`/`field`, `select`, `combobox`, `searchfield`,
`slider`, `item`/`listitem`/`row`, `option`, `menuitem`, `cell`, `node`, `title`/`heading`, `image`, `icon`,
`tile`, `avatar`, `step`; `text`, `label`, `message` match visible text. Any other word is tried as an
ARIA role.

### Areas

`page`, `view`, `page header` (`header`), `page title`, `page footer` (`footer`), `page content` (`content`),
`toolbar`, `table toolbar`, `tab bar`, `table`, `list`, `form`, `dialog`, `popover`, `message toast`,
`message popover`. Any other name is looked up as the title (accessible name) of a region, group, toolbar,
dialog, form, list or table.

When a dialog or popover is open, steps without an area look inside it, like a user would.

## This repository's tests

The package is tested against every `sap.m` sample of the
[OpenUI5 demo kit](https://github.com/UI5/openui5/tree/master/src/sap.m/test/sap/m/demokit/sample), UI5 1.154.0.

- `test/host/` hosts one sample per page, like the demo kit does: `sample.html?id=Button`. Its small server
  proxies `resources/` and `test-resources/` to the OpenUI5 SDK and caches them in `.ui5-cache/`.
- `test/features/steps/` hand-written features using every step on chosen samples.
- `test/features/samples/` one generated smoke feature per sample (tag `@smoke`), made from what the sample shows:
  its title, buttons per area, links, tabs, switches, disabled buttons, and pressing one button.
  Regenerate with `npm run features:samples`. Samples with nothing a user can interact with get no feature;
  they are listed in `test/samples.json` under `skipped`.

```sh
npm test               # everything
npm run test:steps     # hand-written features
npm run test:samples   # generated sample smoke features
npm run serve          # the sample host on http://localhost:8765/sample.html?id=Button
```

CI (`.github/workflows/ci.yml`) lints, checks that every feature step has a definition, runs the step
features, and runs the sample features in four shards.

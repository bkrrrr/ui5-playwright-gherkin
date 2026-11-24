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
  learn for testers, easy to write for an AI. The word names the kind of control as a user sees it
  ("button", "row", "tab"), not the UI5 class; `I press "Save"` presses anything with that text.
- **Areas.** Each step can be narrowed to a part of the page: `at the "page footer"`, `at the "dialog"`,
  `at the "table toolbar"`, or any region by its title: `at the "Shipping address"`. Areas know
  sap.m.Page, sap.f.DynamicPage, sap.uxap.ObjectPageLayout and sap.tnt.ToolPage.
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

One pattern covers almost everything: **verb · target · location**.

```gherkin
When I press the button "Save" at the "page footer"
#    verb    target              location
```

Every verb works with every target and every location.

| Targets | |
|---|---|
| `the <word> "<text>"` | a control of a kind with that text or label: `the button "Save"`, `the tab "Items"`, `the row "HT-1000"` |
| `the <n>. <word>` | by position: `the 2. row`, `the 1. input`, `the 3. button` |
| `"<text>"` | anything with that text or label: `"Save"`, `"Email"` |
| `a <word>` | any of a kind (only with *see* / *not see*): `a dialog`, `a text` |

| Locations | |
|---|---|
| *(none)* | the open dialog or popover, else the area looked at, else the page |
| `at the "<area>"` | `page header`, `page title`, `page footer`, `page content`, `navigation`, `toolbar`, `table toolbar`, `tab bar`, `table`, `list`, `form`, `dialog`, `popover`, `message toast`, `message popover`, `view`, `page`, or any region by its title: `at the "Shipping address"` |
| `in the <n>. row` | inside a row of the table or list |
| `in the row "<text>"` | inside the row that contains the text |

| Verbs | |
|---|---|
| `When I press <target>` | click |
| `When I hover over <target>` | |
| `When I write "<value>" into <target>` | input by label, accessible name, placeholder, or position (`into the 2. input`) |
| `When I select "<value>" in <target>` | Select, ComboBox, MultiComboBox |
| `Then I should see <target>` | |
| `Then I should not see <target>` | |
| `Then I expect that <target> is "<state>"` | see states below |
| `Then the value of <target> is "<value>"` | an input's value, a Select's shown text |

A few steps outside the pattern:

| Step | |
|---|---|
| `Given I open the site "<name>"` | a name from `ui5Sites`, or a URL/path |
| `Given I open the site "<name>" with the parameters: "a", "b"` | fills `{0}`, `{1}` of the site's URL |
| `Given I use a "phone"` | window size: `phone`, `tablet`, `desktop` |
| `When I write "<text>"` | types into the focused field, keeps the focus (suggestions, search) |
| `When I press "<key>" key` | `Enter`, `Escape`, `Tab`, `ArrowDown`, `Control+A` … |
| `When I look at the "<area>"` / `When I look at the whole page` | following steps look only at that area |
| `Then I should see <n> <words>` (+ location) | counts: `I should see 5 rows`, `I should see 3 buttons at the "toolbar"` |
| `Then I should see the rows` (+ `at the "<area>"`) | cells by column header, see below |
| `Then the URL should contain "<text>"` | |
| `Then no errors occurred` | no uncaught JavaScript error since the site was opened |
| `When I debug` | opens the Playwright inspector |

```gherkin
Then I should see the rows
	| $row | Product           | Price  | $highlight |
	| 1    | Notebook Basic 15 | 956.00 | Success    |
```

`$row` is 1-based; `$highlight` is the row's highlight.

**States:** `enabled`, `disabled`, `visible`, `hidden`, `checked`, `unchecked`, `on`, `off`, `selected`,
`not selected`, `pressed`, `expanded`, `collapsed`, `focused`, `editable`, `read only`; value states
`Error`, `Warning`, `Success`, `Information`; any other word is a UI5 look, e.g. `emphasized`.

**Words:** `button`, `link`, `tab`, `checkbox`, `radio`, `switch`, `input`/`field`, `select`, `combobox`,
`searchbox`, `slider`, `row`/`item`, `option`, `menuitem`, `cell`, `node`, `title`/`heading`, `dialog`,
`popover`, `image`, `icon`, `tile`, `avatar`, `step`, `toolbar`, `list`, `table`; `text`, `label`,
`message` mean any visible text. Any other word is tried as an ARIA role.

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

## This repository's tests

The package is tested against every sample of the OpenUI5 demo kit, all libraries (sap.m, sap.f, sap.uxap,
sap.ui.layout, sap.ui.table, sap.ui.unified, sap.tnt, sap.ui.core, sap.ui.mdc, …), UI5 1.154.0. The samples
come from [the OpenUI5 repository](https://github.com/UI5/openui5), listed in `test/samples.json`.

- `test/host/` hosts one sample per page, like the demo kit does: `sample.html?id=Button` (sap.m) or
  `sample.html?id=sap.f/DynamicPageFreeStyle`. Its small server proxies `resources/` and `test-resources/`
  to the OpenUI5 SDK and caches them in `.ui5-cache/`.
- `test/features/steps/` hand-written features using every step.
- `test/features/samples/<library>/` one generated smoke feature per sample (tag `@smoke`), made from what
  the sample shows: titles, buttons per page area, links, tabs, inputs, rows, disabled and read-only controls,
  and up to three interactions. Each step is checked in the page before it is written, and each interaction
  is tried first. Regenerate with `npm run features:samples` (`WORKERS=n` sets the parallel browsers).
  - Samples with nothing a user can interact with get no feature: `skipped` in `test/samples.json`.
  - Interactions that make the sample itself throw are left out: `sampleErrors` in `test/samples.json`.
  - Samples that do not load at this UI5 version (broken in the SDK) are listed with their error: `notLoading`.
  - OPA/QUnit samples are test pages, not apps, and are skipped.

```sh
npm test               # everything
npm run test:steps     # hand-written features
npm run test:samples   # generated sample smoke features
npm run serve          # the sample host on http://localhost:8765/sample.html?id=Button
```

CI (`.github/workflows/ci.yml`) lints, checks that every feature step has a definition, runs the step
features, and runs the sample features in six shards.

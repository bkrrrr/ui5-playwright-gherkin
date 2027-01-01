# Writing your own steps

When no step says what you need, write one with the API this package's own steps are made of.
Every step in [`src/steps/`](../src/steps/) uses only this API, and a unit test keeps it that way, so
each step there is also an example.

```js
// features/steps/approve.js, listed in defineUi5BddConfig({ steps: "features/steps/*.js" })
import { When, Then, defineSentence } from "ui5-playwright-gherkin";
import { expect } from "@playwright/test";

// A fixed sentence
When("I approve the travel", async ({ ui5 }) => {
	await ui5.press(await ui5.findControl("button", "Approve", { at: "page footer", strict: true }));
	await ui5.press(await ui5.findControl("button", "OK", { at: "dialog", strict: true }));
});

// A sentence with <target>: one step for every target and every location, like the built-in ones
//   When I approve the row "4711"   ·   When I approve the 2. row at the "Travels"
defineSentence(When, "I approve <target>", async ({ ui5 }, target) => {
	await ui5.press(await target.find({ strict: true }));
	await ui5.press(await ui5.findControl("button", "Approve", { strict: true }));
});

// Your own check, written in step text
Then("the travel is approved", async ({ ui5 }) => {
	const status = await ui5.locate('the text "Approved" at the "page header"').find();
	await expect(status).toBeVisible();
});
```

In the browser, import from `ui5-playwright-gherkin/api`: it has
everything below without Playwright's test runner.

## How it fits together

```
step text            When I press  the button "Save"  at the "page footer"
                          verb     <target>           <location>
                                    │                  │
src/vocabulary/      target.js ─────┘   location.js ───┘     what a step can say (data and grammar)
                     kind.js  area.js  state.js
                                    │
src/grammar/         defineSentence → TargetReference          one sentence → all its steps
                                    │
src/find/ …          Kind  Field  Areas  Finder  Table  ElementState    finding as a user would
                                    │
src/page/Ui5Page.js  ui5.find…() · ui5.press() · ui5.write() …          the `ui5` fixture
```

Each `<placeholder>` of a step has a file of the same name in [`src/vocabulary/`](../src/vocabulary/)
and the same key in [`steps.json`](../steps.json):

| In a step | File | Constants | `steps.json` |
|---|---|---|---|
| `<target>` | [target.js](../src/vocabulary/target.js) | `TARGETS`, `SEEABLE_TARGETS`; classes `KindWithText`, `KindAtPosition`, `AnyWithText`, `AnyOfKind`; `quote` | `targets` |
| `<location>` | [location.js](../src/vocabulary/location.js) | `LOCATIONS`, `TABLE_LOCATIONS`; classes `InScope`, `AtArea`, `InRowAt`, `InRowContaining` | `locations` |
| `<kind>` | [kind.js](../src/vocabulary/kind.js) | `KIND_ROLES`, `TEXT_KINDS`, `POPUP_KINDS`, `ROW_KINDS`, `INPUT_KINDS`, `INPUT_ROLES`, `TYPEABLE_SELECTOR`, `ROLE_KINDS` | `kinds` |
| `<area>` | [area.js](../src/vocabulary/area.js) | `PAGE_AREAS`, `POPUP_AREAS`, `SPECIAL_AREAS`, `AREA_ALIASES`, `REGION_ROLES`, `OPEN_POPUPS`, `OPENED` | `areas` |
| `<state>` | [state.js](../src/vocabulary/state.js) | `STATES`, `ARIA_STATES`, `VALUE_STATES`, `INPUT_STATES` | `states` |

All of them are exported by the package: `import { KIND_ROLES, PAGE_AREAS } from "ui5-playwright-gherkin"`.

## The `ui5` fixture (`Ui5Page`)

Every step gets `{ ui5, page }`: `ui5` is the app as a scenario sees it, `page` Playwright's page.

### Finding what a user means

All find methods wait until the element shows (default 10 s, `timeout` in ms), and look where a step
without a location looks (the open dialog, else the area looked at, else the page) unless you say
where. They return a Playwright `Locator`.

| Method | Like in a step | |
|---|---|---|
| `ui5.locate(text)` | any `<target><location>` | a `TargetReference` from step text: `ui5.locate('the link "Details" in the row "HT-1000"')` |
| `ui5.findControl(kind, text, options)` | `the button "Save"` | a control of a `<kind>` with that text or label |
| `ui5.findText(text, options)` | `"Save"` | anything with that text: a control named so, a label, a text |
| `ui5.findField(label, options)` | `I write "x" into "Name"` | an input by label, accessible name, placeholder, tooltip; `editable: false` takes display fields too |
| `ui5.findNth(kind, position, options)` | `the 2. row` | the n-th (1-based) visible one of a kind |
| `ui5.findArea(name)` | `at the "page footer"` | an `<area>`, or a region by its title |
| `ui5.scope()` | (no location) | where steps look without a location |

Options, all optional:

| Option | Means | Like in a step |
|---|---|---|
| `at: "page footer"` | inside this area | `at the "page footer"` |
| `inRow: "HT-1000"` | inside the row containing this text | `in the row "HT-1000"` |
| `inRow: 2` | inside the 2. row | `in the 2. row` |
| `strict: true` | fail when several elements match equally well, instead of taking the first | (every action) |
| `timeout: 5000` | wait this long, in ms | |
| `editable: true` | `findField` only: inputs a user can type into | `I write` |

### Acting

After each action the page is waited for: not busy, popups opened, animations ended. Do not add waits.

| Method | |
|---|---|
| `ui5.press(element)` | clicks like a user (on the control when a part of it covers the element) |
| `ui5.hover(element)` | |
| `ui5.write(input, value)` | fills and leaves the field (UI5's change event) |
| `ui5.select(box, value)` | opens a Select / ComboBox / value help and picks the option |
| `ui5.type(text)` | types into the focused field, keeps the focus |
| `ui5.pressKey(key)` | `"Enter"`, `"Escape"`, `"Control+A"` … |
| `ui5.openToolbarOverflowIfPresent()` | opens the `"Additional Options"` menu when the toolbar overflow trigger is visible |
| `ui5.open(site, parameters)` · `ui5.navigate(site)` · `ui5.goBack()` | sites from `ui5Sites` |
| `ui5.lookAt(area)` | following finds look only there; `null` for the whole page |
| `ui5.logInAs(role)` · `ui5.useDevice(name)` · `ui5.resize(size)` | |
| `ui5.remember(name, value)` · `ui5.recall(text)` | `$name` values |

### Reading and checking

These do not wait; poll them: `await expect.poll(() => …).toBe(…)`.

| Method | |
|---|---|
| `ui5.stateOf(element).is(state)` | a `<state>`: `"disabled"`, `"selected"`, `"Error"`, a UI5 look like `"emphasized"` |
| `ui5.valueOf(element)` | an input's value, a Select's text, a display field's text |
| `ui5.count(kind, where)` | visible elements of a kind; rows are the line items, or the table's total when not all are loaded; an error when its title has a smaller number than it has rows |
| `ui5.table(where)` | a `Table`: `expectSomeRow({ Product: "Notebook" })`, `expectRow(2, {...})`, `visibleColumns()` |
| `reference.isVisible()` | is a `TargetReference` visible right now? |

```js
const save = await ui5.findControl("button", "Save");
await expect.poll(() => ui5.stateOf(save).is("enabled")).toBe(true);
await expect.poll(() => ui5.count("row", { at: "Products" })).toBe(3);
```

## `defineSentence`: one sentence, every target and location

```js
defineSentence(Keyword, sentence, async ({ ui5, page }, target, ...values) => {}, options)
```

- `sentence` contains `<target>` (a target and a location) or `<location>` (a location only), plus
  Cucumber parameters of its own: `"I write {string} into <target>"`.
- It registers one step per target and location: `I approve the {word} {string}`,
  `… at the {string}`, `I approve the {int}. {word} in the row {string}` …
- The function gets the fixtures, a `TargetReference`, then the values of the sentence's own parameters
  (and a data table, with `dataTable: true`).
- `options.targets`: `TARGETS` (default) or `SEEABLE_TARGETS` (also `a dialog`); `options.locations`:
  `LOCATIONS` (default) or `TABLE_LOCATIONS` (page or area only).

A `TargetReference` is the `<target>` in its `<location>`:

| | |
|---|---|
| `await target.find({ strict: true })` | the element it means |
| `await target.findField({ editable: true, strict: true })` | the input it means (by label, or `the 2. input`) |
| `await target.isVisible()` | visible right now? |
| `await target.root()` | where it is looked for (for `<location>`-only sentences) |
| `String(target)` | as written in the step: `the button "Save" at the "dialog"`, for messages |
| `target.target`, `target.location` | the parts: `target.target instanceof AnyWithText` |

## More kinds and areas without new steps: `extend`

```js
import { extend } from "ui5-playwright-gherkin/extend";

extend({
	kinds: { card: ["article", "group"] },          // the card "Sales"
	areas: { "filter bar": ".sapUiCompFilterBar" },  // at the "filter bar" (added to the known one)
	popupAreas: { "side panel": ".mySidePanel" },    // found anywhere in the document
	busy: [() => !!document.querySelector(".myAppStarting")]   // steps wait while this is true; runs in the page
});
```

Call it where your steps file loads, so it runs in every worker. The added names show up in
`steps.json` after `npm run catalog`.

## Underneath, for special cases

When a `ui5` method is not enough, the classes it uses are exported too:

| Class | |
|---|---|
| `Kind.of("button")` | `.find(root, text)`, `.findNth(root, n)`, `.findAll(root)`, `.count(root)`, `.candidates(root, text)`, `.roles` |
| `Field.find(root, label, options)` | the input finder behind `findField` |
| `Areas.find(page, within, name)` | the area finder behind `findArea` |
| `Finder.findOne(candidates, options)` | the first visible match of locators tried best first; `Finder.asPartialMatch(locators)` marks weaker ones; `Finder.findAll`, `Finder.isAnyVisible` |
| `Table.in(root)`, `Table.rows(root)`, `Table.count(root)` | tables and lists |
| `new ElementState(locator)` | `.is(state)`, `.value()`, `.aria(name)` |

The rule stays the same as for the built-in steps: the DOM only. Find elements by ARIA role,
accessible name, label and visible text, never through UI5's runtime.

## Types in the editor

The sources carry JSDoc types. VS Code reads them without setup: autocomplete, parameter hints, docs on
hover. In this repository, `jsconfig.json` also checks `src/` as you type. For TypeScript projects,
the published package ships `.d.ts` files, which `npm run types` writes to `types/` before publishing
(it needs `typescript` installed).

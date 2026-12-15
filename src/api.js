// The API for writing steps: what this package's own steps are made of, and what yours can use when no
// step says what you need. Browser-safe (no @playwright/test, no Node): the same steps run in Playwright
// and in a browser driver with Playwright's API. How to use it: docs/api.md.
//
//   ui5 (Ui5Page)       the fixture: locate/find what a user means, press/write/select, check state
//   defineSentence      one sentence with <target> or <location> -> a step for every target and location
//   TargetReference     what a step gets for <target>: find(), findField(), isVisible(), root()
//   vocabulary          every constant a step can name (kinds, areas, states, targets, locations)
//   Kind, Field, Areas, Finder, Table, ElementState   the finders and readers underneath, for special cases
//   extend              more kinds and areas, without new steps

export { Ui5Page } from "./page/Ui5Page.js";
export { parseList } from "./page/Sites.js";
export { defineSentence } from "./grammar/Sentence.js";
export { TargetReference } from "./grammar/TargetReference.js";
export * from "./vocabulary/index.js";
export { Kind } from "./find/Kind.js";
export { Field } from "./find/Field.js";
export { Areas } from "./find/Areas.js";
export { DEFAULT_TIMEOUT, Finder } from "./find/Finder.js";
export { userClick } from "./find/click.js";
export { Table } from "./table/Table.js";
export { ElementState } from "./state/ElementState.js";
export { extend } from "./extend.js";
export { nestedStep } from "./fixtures.js";

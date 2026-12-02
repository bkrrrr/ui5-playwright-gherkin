// The step catalog: everything a tester or an AI needs to write steps, as data. Its keys are the
// placeholders of the steps (targets, locations, kinds, areas, states: src/vocabulary/).
// `npm run catalog` writes it to steps.json; test/unit/catalog.spec.js keeps it complete.

import { Areas } from "./find/Areas.js";
import { Kind } from "./find/Kind.js";
import { LOCATIONS } from "./vocabulary/location.js";
import { SEEABLE_TARGETS } from "./vocabulary/target.js";
import { STATES } from "./vocabulary/state.js";
import { stepList } from "./steps/index.js";

export const VERBS = [
	{ step: "When I press <target><location>", does: "clicks", example: "When I press the button \"Save\" at the \"page footer\"" },
	{ step: "When I hover over <target><location>", does: "moves the mouse over it", example: "When I hover over the button \"Info\"" },
	{ step: "When I write \"<value>\" into <target><location>", does: "fills an input found by label, accessible name, placeholder or position, then leaves it", example: "When I write \"Jane\" into \"Name\"" },
	{ step: "When I select \"<value>\" in <target><location>", does: "opens a Select/ComboBox and picks the option", example: "When I select \"Germany\" in \"Country\"" },
	{ step: "Then I should see <target><location>", does: "waits until it is visible", example: "Then I should see the text \"Saved\" at the \"message toast\"" },
	{ step: "Then I should not see <target><location>", does: "waits until it is not visible", example: "Then I should not see a dialog" },
	{ step: "Then I expect that <target><location> is \"<state>\"", does: "checks a state", example: "Then I expect that the 2. row is \"selected\"" },
	{ step: "When I remember the value of <target><location> as \"<name>\"", does: "keeps an input's value or a field's text; later steps use it as $name in any text", example: "When I remember the value of \"Customer\" as \"customer\"" },
	{ step: "When I remember the ID of <target><location> as \"<name>\"", does: "like the value, but of \"Description (ID)\" only the ID", example: "When I remember the ID of \"Travel\" as \"travel\"" },
	{ step: "Then the value of <target><location> is \"<value>\"", does: "checks an input's value or a Select's shown text", example: "Then the value of \"Name\" is \"Jane\"" }
];

export const FIXED = [
	{ step: "Given I open the site \"<name>\"", does: "opens a site from ui5Sites, or a URL/path, and waits for UI5" },
	{ step: "Given I open the site \"<name>\" with the parameters: \"a\", \"b\"", does: "fills {0}, {1} of the site's URL" },
	{ step: "Given I navigate to the site \"<name>\"", does: "goes there without starting over (a @journey goes on where the scenario before ended); stays if it is shown" },
	{ step: "Given I am logged in as \"<role>\"", does: "the test user of a role (ui5Users), for the next steps; comes before I open the site" },
	{ step: "Given I use a \"<device>\"", does: "window size: phone, tablet, desktop" },
	{ step: "When I write \"<text>\"", does: "types into the focused field and keeps the focus (suggestions, search)" },
	{ step: "When I press \"<key>\" key", does: "a key as Playwright names it: Enter, Escape, Tab, ArrowDown, Control+A" },
	{ step: "When I go back", does: "the browser's back button (previous page, or previous app in the launchpad)" },
	{ step: "When I look at the \"<area>\"", does: "following steps look only at that area" },
	{ step: "When I look at the whole page", does: "ends I look at" },
	{ step: "When I open the toolbar overflow if present", does: "opens the toolbar's Additional Options menu when available" },
	{ step: "When I debug", does: "opens the Playwright inspector" },
	{ step: "Then I should see <n> <kinds><location>", does: "counts; rows/items count what the table reports (title counter, growing trigger, aria-rowcount)" },
	{ step: "Then I should see rows<location>", does: "data table: rows like these exist, cells by column header; $row pins a line to that row (1-based), $highlight; also \"the rows\"" },
	{ step: "Then I should see the columns<location>", does: "data table of visible column headers in order; a first column phone/tablet/desktop checks each at that window size" },
	{ step: "Then the URL should contain \"<text>\"", does: "" },
	{ step: "Then no errors occurred", does: "no uncaught JavaScript error since the site was opened" }
];

export const RULES = [
	"Steps are <verb> <target><location>; every verb works with every target and location.",
	"Name controls by what a user sees: the <kind> (button, row, tab ...) and its visible text or label, not ids or UI5 class names.",
	"Without a location, steps look into the open dialog or popover, else the area looked at, else the whole page.",
	"Actions (press, hover, write, select, expect, value) fail when several elements match equally well; then add a location or a position.",
	"Texts are matched exactly first, then as part of the name or text.",
	"After every action the steps wait until UI5 is not busy and animations have ended; do not add waits.",
	"Use the app's language for texts (ui5Language option).",
	"Scenarios of a feature tagged @journey @mode:serial run in order in one page and share remembered values; they start with I navigate to the site.",
	"$name in any text of a step is a value remembered earlier in the scenario (I remember the value of ... as \"name\").",
	"A repo may add its own sentences made of these steps (macros): they are listed with the steps and used like them."
];

export function catalog() {
	return {
		rules: RULES,
		verbs: VERBS,
		targets: SEEABLE_TARGETS.map((t) => t.expression.replace("a/an", "a (or an)")
			.replace("{word}", "<kind>").replace("{string}", "\"<text>\"").replace("{int}", "<n>")),
		locations: LOCATIONS.map((l) => l.expression.trim().replace("{string}", "\"<text or area>\"").replace("{int}", "<n>") || "(none)"),
		fixed: FIXED,
		kinds: Kind.roles(),
		states: STATES,
		areas: Areas.names(),
		expressions: stepList().map((r) => `${r.keyword} ${r.expression}`)
	};
}

// DOM-only helpers for UI5 pages.
//
// Rule of this package: we never call into UI5 (no sap.ui.getCore(), no RecordReplay,
// no OPA). Controls are found like a user finds them: by ARIA role, accessible name,
// label and visible text. UI5's stable CSS classes are only used to name page areas.

import { expect } from "@playwright/test";

const DEFAULT_TIMEOUT = 10_000;

/** Visible busy indicators of UI5 (local busy state, BusyDialog, BusyIndicator). */
const BUSY = ".sapUiLocalBusyIndicator:visible, .sapMBusyDialog:visible, .sapUiBlockLayerOnly:visible";

/**
 * Waits until a UI5 page is usable: a view is rendered, something in it is visible
 * and no busy indicator is shown.
 */
export async function waitForUi5(page, { timeout = 30_000 } = {}) {
	await page.locator(".sapUiView").first().waitFor({ state: "attached", timeout });
	await expect(page.locator(".sapUiView :visible").first(), "a UI5 view shows content").toBeAttached({ timeout });
	await waitForNotBusy(page, { timeout });
}

export async function waitForNotBusy(page, { timeout = DEFAULT_TIMEOUT } = {}) {
	await expect(page.locator(BUSY), "UI5 is not busy").toHaveCount(0, { timeout });
}

// ---------------------------------------------------------------------------------
// Areas: named parts of a page that steps can be scoped to ("at the 'page footer'").
// ---------------------------------------------------------------------------------

/**
 * Page areas as CSS selectors, across UI5 page controls: sap.m.Page, sap.f.DynamicPage
 * (also semantic pages), sap.uxap.ObjectPageLayout, sap.tnt.ToolPage, plus ARIA landmarks.
 */
export const AREA_SELECTORS = {
	"page header": ".sapFDynamicPageTitleWrapper, .sapFDynamicPageHeader, .sapMPageHeader, .sapMPageSubHeader, " +
		".sapUxAPObjectPageHeaderTitle, .sapUxAPObjectPageHeaderContent, .sapMSemanticPageHeader, .sapTntToolPageHeader, [role=banner]",
	"page title": ".sapFDynamicPageTitleWrapper, .sapMPageHeader, .sapUxAPObjectPageHeaderTitle, [role=banner]",
	"page footer": ".sapFDynamicPageFooter, .sapMPageFooter, .sapMSemanticPageFooter, .sapUxAPObjectPageFooter, [role=contentinfo]",
	"page content": ".sapFDynamicPageContent, .sapMPageEnableScrolling, .sapUxAPObjectPageContainer, .sapTntToolPageMain, [role=main]",
	navigation: ".sapTntSideNavigation, .sapUxAPAnchorBar, [role=navigation]",
	toolbar: "[role=toolbar], .sapMTB",
	"table toolbar": ".sapMListHdrTBar, .sapMListInfoTBar, .sapUiTableHdr, .sapUiTableExt",
	"tab bar": "[role=tablist]",
	table: "[role=grid], [role=treegrid], table",
	list: "[role=list], [role=listbox], [role=tree], ul.sapMListUl",
	form: ".sapUiForm, .sapUiSimpleForm, [role=form]"
};
/** Areas outside the page: popups, found anywhere in the document. */
const POPUP_SELECTORS = {
	dialog: ".sapMDialog:visible, [role=dialog]:visible, [role=alertdialog]:visible",
	popover: ".sapMPopover:visible",
	"message toast": ".sapMMessageToast",
	"message popover": ".sapMMsgPopover:visible, .sapMMsgView:visible"
};
const ALIASES = { header: "page header", footer: "page footer", content: "page content", "table header": "table toolbar" };

function knownArea(root, page, key) {
	key = ALIASES[key] || key;
	if (key === "page") {
		return root;
	}
	if (key === "view") {
		return root.locator(".sapUiView").first();
	}
	if (POPUP_SELECTORS[key]) {
		return page.locator(POPUP_SELECTORS[key]).last();
	}
	return AREA_SELECTORS[key] ? root.locator(AREA_SELECTORS[key]) : null;
}

/** Roles that name a region of a page; used for areas given by their title. */
const REGION_ROLES = ["dialog", "alertdialog", "region", "group", "toolbar", "form", "navigation", "grid", "list", "listbox", "tablist", "banner", "contentinfo", "complementary", "tabpanel"];

export const areaNames = () => ["page", "view", ...Object.keys(AREA_SELECTORS), ...Object.keys(POPUP_SELECTORS), ...Object.keys(ALIASES)];

/**
 * Resolves an area name to a visible locator. Known names ("page footer", "dialog",
 * "table toolbar", ...) map to UI5 page parts; any other name is looked up as the
 * accessible name of a region, toolbar, dialog, list, table, form ...
 */
export async function area(page, root, name, { timeout = DEFAULT_TIMEOUT } = {}) {
	const key = name.trim().toLowerCase();
	const known = knownArea(root, page, key);
	const candidates = known
		// all visible matches: a page can have a header and a sub-header, both "page header"
		? [known.locator("visible=true")]
		: REGION_ROLES.map((role) => root.getByRole(role, { name, exact: true }))
			.concat(REGION_ROLES.map((role) => root.getByRole(role, { name })));
	return firstVisible(candidates, { timeout, what: `area "${name}"`, keepAll: !!known });
}

// ---------------------------------------------------------------------------------
// Controls: a word from the step ("button", "link", "tab" ...) plus a text.
// ---------------------------------------------------------------------------------

/** Words used in steps mapped to ARIA roles. Unknown words are tried as role names. */
const CONTROL_ROLES = {
	button: ["button", "menuitem"],
	link: ["link"],
	tab: ["tab"],
	checkbox: ["checkbox"],
	radio: ["radio"],
	radiobutton: ["radio"],
	switch: ["switch", "checkbox"],
	input: ["textbox", "combobox", "searchbox", "spinbutton"],
	field: ["textbox", "combobox", "searchbox", "spinbutton"],
	textbox: ["textbox"],
	textarea: ["textbox"],
	select: ["combobox", "button"],
	combobox: ["combobox"],
	searchfield: ["searchbox", "textbox"],
	slider: ["slider"],
	item: ["listitem", "option", "row", "treeitem", "menuitem", "tab", "gridcell"],
	listitem: ["listitem", "option", "row", "treeitem"],
	menulistitem: ["menuitem", "listitem"],
	menuitem: ["menuitem"],
	option: ["option"],
	row: ["row", "listitem", "option", "treeitem"],
	cell: ["gridcell", "cell"],
	node: ["treeitem"],
	heading: ["heading"],
	title: ["heading"],
	dialog: ["dialog", "alertdialog"],
	popover: ["dialog"],
	image: ["img"],
	icon: ["img", "presentation"],
	step: ["listitem", "option", "button"],
	tile: ["link", "button", "article", "listitem", "group"],
	avatar: ["img", "button"],
	toolbar: ["toolbar"],
	list: ["list", "listbox", "tree"],
	table: ["grid", "table", "treegrid"]
};

/** Words that mean "any visible text", not a particular control. */
const TEXT_WORDS = new Set(["text", "label", "message", "value", "status"]);

export function controlCandidates(root, word, text) {
	const w = word.toLowerCase().replace(/[^a-z]/g, "");
	const byText = [root.getByText(text, { exact: true }), root.getByText(text)];
	if (TEXT_WORDS.has(w)) {
		return w === "label" ? [root.getByLabel(text, { exact: true }), ...byText] : byText;
	}
	const roles = CONTROL_ROLES[w] || [w];
	const exact = roles.map((role) => root.getByRole(role, { name: text, exact: true }));
	const loose = roles.map((role) => root.getByRole(role, { name: text }));
	// UI5 sometimes does not expose the visible text as accessible name (e.g. tooltips win):
	// fall back to the role element that contains the text.
	const containing = roles.map((role) => root.getByRole(role).filter({ hasText: text }));
	return [...exact, ...loose, ...containing, ...(word === "button" ? [] : byText)];
}

/** Any element a user could mean by a text: a control with that name, a label, or text. */
export function anyCandidates(root, text) {
	return [
		root.getByRole("button", { name: text, exact: true }),
		root.getByRole("link", { name: text, exact: true }),
		root.getByRole("tab", { name: text, exact: true }),
		root.getByRole("menuitem", { name: text, exact: true }),
		root.getByRole("option", { name: text, exact: true }),
		root.getByRole("checkbox", { name: text, exact: true }),
		root.getByRole("radio", { name: text, exact: true }),
		root.getByLabel(text, { exact: true }),
		root.getByText(text, { exact: true }),
		root.getByRole("button", { name: text }),
		root.getByText(text)
	];
}

export async function control(root, word, text, options = {}) {
	return firstVisible(controlCandidates(root, word, text), { what: `${word} "${text}"`, ...options });
}

/** All visible elements of a kind ("button", "row" ...). */
export function ofKind(root, word) {
	const w = word.toLowerCase().replace(/[^a-z]/g, "");
	if (/^(row|item|listitem)$/.test(w)) {
		return rows(root);
	}
	if (TEXT_WORDS.has(w)) {
		return root.getByText(/\S/).locator("visible=true");
	}
	return (CONTROL_ROLES[w] || [w]).map((role) => root.getByRole(role)).reduce((a, b) => a.or(b)).locator("visible=true");
}

/** The n-th (1-based) visible control of a kind, e.g. the 2. row or the 1. button. */
export async function nthControl(root, word, n, { timeout = DEFAULT_TIMEOUT } = {}) {
	const w = word.toLowerCase().replace(/[^a-z]/g, "");
	const locators = w === "row" ? [rows(root)]
		: TEXT_WORDS.has(w) ? [root.getByText(/\S/)]
			: (CONTROL_ROLES[w] || [w]).map((role) => root.getByRole(role));
	const deadline = Date.now() + timeout;
	do {
		for (const loc of locators) {
			const visible = loc.locator("visible=true");
			if (await visible.count() >= n) {
				return visible.nth(n - 1);
			}
		}
		await sleep(100);
	} while (Date.now() < deadline);
	throw new Error(`no ${n}. ${word} found (waited ${timeout} ms)`);
}

// ---------------------------------------------------------------------------------
// Inputs, rows, tables
// ---------------------------------------------------------------------------------

/** A user input found by its label, accessible name, placeholder or tooltip. */
export async function field(root, label, options = {}) {
	const roles = ["textbox", "combobox", "searchbox", "spinbutton", "slider"];
	return firstVisible([
		root.getByLabel(label, { exact: true }),
		...roles.map((role) => root.getByRole(role, { name: label, exact: true })),
		root.getByPlaceholder(label, { exact: true }),
		root.getByLabel(label),
		...roles.map((role) => root.getByRole(role, { name: label })),
		root.getByPlaceholder(label),
		root.getByTitle(label, { exact: true })
	], { what: `input "${label}"`, ...options });
}

/**
 * Clicks like a user: parts of one UI5 control can cover each other (an icon or a label
 * over a Select's button), so when the click lands on another part, click the control's
 * root element, which is what the user sees and clicks.
 */
export async function userClick(locator) {
	try {
		await locator.click({ timeout: 5_000 });
	} catch (e) {
		if (!/intercepts pointer events/.test(e.message)) {
			throw e;
		}
		await locator.locator("xpath=ancestor-or-self::*[@data-sap-ui][1]").click({ timeout: 5_000 });
	}
}

const NOT_DATA = ":not(.sapMListTblHeader):not(.sapMListNoData):not(.sapMGrowingListTrigger):not(.sapMListTblSubRow):not(.sapUiTableColHdrTr)";

/** Data rows of tables and lists in root, or of root itself (no header rows, no "no data" rows). */
export function rows(root) {
	return root.locator([
		"[role=row]", "tbody > tr", "[role=listitem]", "[role=option]", "[role=treeitem]", "ul.sapMListUl > li"
	].map((s) => s + NOT_DATA).join(", "))
		.filter({ hasNot: root.page().locator("[role=columnheader]") })
		.locator("visible=true");
}

/** Column index (0-based) of a table column with the given header text. */
export async function columnIndex(table, header, { timeout = DEFAULT_TIMEOUT } = {}) {
	const headers = table.locator("[role=columnheader]:visible, th:visible");
	let texts = [];
	const deadline = Date.now() + timeout;
	do {
		texts = (await headers.allInnerTexts()).map((t) => t.trim());
		const exact = texts.findIndex((t) => t === header);
		const index = exact >= 0 ? exact : texts.findIndex((t) => t.includes(header));
		if (index >= 0) {
			return index;
		}
		await sleep(100);
	} while (Date.now() < deadline);
	throw new Error(`column "${header}" not found, columns are: ${texts.join(" | ")}`);
}

/** Cells of a row, in column order (header cells and helper cells excluded). */
export function cells(row) {
	return row.locator(":scope > [role=gridcell], :scope > td:not(.sapMListTblHighlightCell):not(.sapMListTblNavigatedCell):not(.sapMListTblSelCol):not(.sapMListTblDummyCell)");
}

// ---------------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------------

/**
 * Polls a list of locators in priority order and returns the first one that has a
 * visible match. Lets steps say "button 'Save'" without caring whether UI5 exposes
 * that text as accessible name, as tooltip or as plain text.
 */
export async function firstVisible(candidates, { timeout = DEFAULT_TIMEOUT, what = "element", keepAll = false } = {}) {
	const deadline = Date.now() + timeout;
	do {
		for (const candidate of candidates) {
			const visible = candidate.locator("visible=true");
			if (await visible.count() > 0) {
				return keepAll ? visible : visible.first();
			}
		}
		await sleep(100);
	} while (Date.now() < deadline);
	throw new Error(`${what} not found (waited ${timeout} ms)`);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Parses `"a", "b"` (the rest of a step) into ["a", "b"]. */
export function parseList(text = "") {
	return [...text.matchAll(/"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1] ?? m[2]);
}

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

/**
 * Waits until UI5 is not busy and opening/closing popups, sliding columns and other
 * finite CSS animations have ended (document.getAnimations(), a DOM API). Endless
 * animations (busy dots, skeletons) are ignored; after `timeout` it goes on anyway.
 */
export async function waitForSettled(page, { timeout = 2_000 } = {}) {
	await waitForNotBusy(page);
	await page.waitForFunction(() => !document.getAnimations().some((a) => a.playState === "running" &&
		Number.isFinite(a.effect?.getComputedTiming?.().endTime ?? Infinity)), null, { timeout, polling: 50 }).catch(() => {});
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

/** The words steps know for kinds of controls, and the roles they stand for. */
export const words = () => ({ ...Object.fromEntries(Object.entries(CONTROL_ROLES)), ...Object.fromEntries([...TEXT_WORDS].map((w) => [w, ["any visible text"]])) });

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
	return firstVisible(controlCandidates(root, word, text), {
		what: `${word} "${text}"`, explain: () => visibleNames(root, rolesOf(word), text), ...options
	});
}

/** ARIA roles a word stands for ("button" -> button, menuitem). */
export function rolesOf(word) {
	const w = word.toLowerCase().replace(/[^a-z]/g, "");
	return TEXT_WORDS.has(w) ? [] : CONTROL_ROLES[w] || [w];
}

/**
 * For error messages: names of visible elements of these roles (any visible text when no
 * roles), closest to the wanted text first. "button "Sve" not found. Visible buttons: Save ..."
 */
export async function visibleNames(root, roles, wanted = "") {
	const locator = roles.length
		? roles.map((role) => root.getByRole(role)).reduce((a, b) => a.or(b))
		: root.locator("button, a, label, span, div").filter({ hasText: /\S/ });
	const names = await locator.locator("visible=true").evaluateAll((els) => els.slice(0, 300).map((el) =>
		(el.getAttribute("aria-label") || el.innerText || el.getAttribute("title") || "").replace(/\s+/g, " ").trim()
	).filter((n) => n && n.length < 80)).catch(() => []);
	const unique = [...new Set(names)];
	const w = wanted.toLowerCase();
	unique.sort((a, b) => distance(a.toLowerCase(), w) - distance(b.toLowerCase(), w));
	const kind = roles.length ? roles.join("/") + "s" : "texts";
	return unique.length ? `Visible ${kind}: ${unique.slice(0, 12).map((n) => `"${n}"`).join(", ")}` : `No visible ${kind} here.`;
}

/** Edit distance, with a bonus for containing the wanted text, for "did you mean". */
function distance(a, b) {
	if (b && a.includes(b)) {
		return a.length - b.length;
	}
	const row = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (let i = 1; i <= a.length; i++) {
		let prev = row[0];
		row[0] = i;
		for (let j = 1; j <= b.length; j++) {
			const next = row[j];
			row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
			prev = next;
		}
	}
	return row[b.length] + 100;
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
	const count = Math.max(...await Promise.all(locators.map((l) => l.locator("visible=true").count())));
	throw new Error(`no ${n}. ${word} found (waited ${timeout} ms): there ${count === 1 ? "is 1" : `are ${count}`} visible here`);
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
	], { what: `input "${label}"`, explain: () => visibleNames(root, roles, label), ...options });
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

/**
 * How many rows a table or list has, read like a user reads it: the counter in its
 * title ("Products (123)"), the growing trigger ("More [ 20 / 123 ]"), aria-rowcount
 * (tables that render only the visible rows, like sap.ui.table), and last the
 * rendered data rows. With several tables in root, their counts add up.
 */
export async function rowCount(root) {
	const reported = await root.evaluate((rootEl) => {
		const sel = "[role=grid], [role=treegrid], [role=list], [role=tree], table";
		const own = rootEl.matches(sel) ? [rootEl] : [...rootEl.querySelectorAll(sel)];
		const tables = own.filter((t) => t.getClientRects().length && !own.some((o) => o !== t && o.contains(t)) &&
			!t.closest(".sapMPopover, .sapMDialog, .sapMSltPicker, .sapMComboBoxBasePicker"));
		if (!tables.length) {
			return null;
		}
		let total = 0;
		for (const t of tables) {
			const box = t.closest(".sapMList, .sapMListBase, .sapUiTable, .sapUiTableCnt") || t.parentElement;
			const title = box?.querySelector(".sapMListHdr, .sapMListHdrTBar, .sapUiTableHdr, .sapUiTableExt, [role=toolbar]");
			const counter = title?.innerText.match(/\((\d[\d,.\s]*)\)/);
			const trigger = box?.querySelector(".sapMGrowingListTrigger")?.innerText.match(/\/\s*(\d[\d,.]*)\s*\]/);
			const toInt = (m) => Number(m[1].replace(/[^\d]/g, ""));
			if (counter) {
				total += toInt(counter);
			} else if (trigger) {
				total += toInt(trigger);
			} else if (t.hasAttribute("aria-rowcount") && Number(t.getAttribute("aria-rowcount")) >= 0) {
				const headerRows = [...t.querySelectorAll("[role=row]")].filter((r) => r.querySelector("[role=columnheader]"))
					.reduce((max, r) => Math.max(max, Number(r.getAttribute("aria-rowindex") || 1)), 0);
				total += Number(t.getAttribute("aria-rowcount")) - headerRows;
			} else {
				return null; // count rendered rows instead
			}
		}
		return total;
	});
	return reported ?? rows(root).count();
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
 * Polls a list of locators in priority order (exact name, part of the name, containing
 * text ...) and returns the first one that has a visible match. Lets steps say
 * "button 'Save'" without caring whether UI5 exposes the text as accessible name,
 * tooltip or plain text.
 *
 * strict: the best matching locator must match one element. When it matches several
 * different ones (two "Delete" buttons), the step fails and says how to pick one,
 * instead of acting on whichever comes first.
 */
export async function firstVisible(candidates, { timeout = DEFAULT_TIMEOUT, what = "element", keepAll = false, strict = false, explain } = {}) {
	const deadline = Date.now() + timeout;
	do {
		for (const candidate of candidates) {
			const visible = candidate.locator("visible=true");
			if (await visible.count() > 0) {
				if (keepAll) {
					return visible;
				}
				const meant = await meaningful(visible);
				if (!meant.length) {
					continue; // only aria-hidden helpers match
				}
				if (strict && meant.length > 1) {
					const names = meant.slice(0, 6).map((m) => `"${m.name}"`).join(", ");
					throw new Error(`${what} is ambiguous: ${meant.length} visible elements match (${names}). ` +
						`Say which one: add a location (at the "<area>", in the 2. row, in the row "<text>") or a position (the 2. <word>).`);
				}
				return visible.nth(meant[0].index);
			}
		}
		await sleep(100);
	} while (Date.now() < deadline);
	const hint = explain ? await explain().catch(() => "") : "";
	throw new Error(`${what} not found (waited ${timeout} ms).${hint ? " " + hint : ""}`);
}

/**
 * The matches a user means: not hidden from assistive technology (UI5 keeps aria-hidden
 * helper inputs next to its controls) and not inside another match (a label inside its
 * button counts once). Returns their index among the matches and a short name.
 */
async function meaningful(locator) {
	return locator.evaluateAll((els) => els.map((el, index) => ({ el, index }))
		.filter(({ el }) => !el.closest("[aria-hidden=true]"))
		.filter(({ el }, _, all) => !all.some((o) => o.el !== el && o.el.contains(el)))
		.map(({ el, index }) => ({ index, name: (el.innerText || el.getAttribute("aria-label") || el.value || "").replace(/\s+/g, " ").trim().slice(0, 40) })));
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Parses `"a", "b"` (the rest of a step) into ["a", "b"]. */
export function parseList(text = "") {
	return [...text.matchAll(/"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1] ?? m[2]);
}

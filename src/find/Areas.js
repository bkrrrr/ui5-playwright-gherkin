// Areas: named parts of a page that steps can be scoped to (`at the "page footer"`).

import { DEFAULT_TIMEOUT, Finder } from "./Finder.js";

/**
 * Page areas as CSS selectors, across UI5 page controls: sap.m.Page, sap.f.DynamicPage
 * (also semantic pages), sap.uxap.ObjectPageLayout, sap.tnt.ToolPage, plus ARIA landmarks.
 */
const PAGE_AREAS = {
	"page header": ".sapFDynamicPageTitleWrapper, .sapFDynamicPageHeader, .sapMPageHeader, .sapMPageSubHeader, " +
		".sapUxAPObjectPageHeaderTitle, .sapUxAPObjectPageHeaderContent, .sapMSemanticPageHeader, .sapTntToolPageHeader, " +
		"[role=banner]",
	"page title": ".sapFDynamicPageTitleWrapper, .sapMPageHeader, .sapUxAPObjectPageHeaderTitle, [role=banner]",
	"page footer": ".sapFDynamicPageFooter, .sapMPageFooter, .sapMSemanticPageFooter, .sapUxAPObjectPageFooter, " +
		"[role=contentinfo]",
	"page content": ".sapFDynamicPageContent, .sapMPageEnableScrolling, .sapUxAPObjectPageContainer, .sapTntToolPageMain, " +
		"[role=main]",
	navigation: ".sapTntSideNavigation, .sapUxAPAnchorBar, [role=navigation]",
	toolbar: "[role=toolbar], .sapMTB",
	"table toolbar": ".sapMListHdrTBar, .sapMListInfoTBar, .sapUiTableHdr, .sapUiTableExt",
	"tab bar": "[role=tablist]",
	table: "[role=grid], [role=treegrid], table",
	list: "[role=list], [role=listbox], [role=tree], ul.sapMListUl",
	form: ".sapUiForm, .sapUiSimpleForm, [role=form]",
	// sap.ui.mdc (Fiori elements for OData V4); the SAPUI5 package adds sap.ui.comp's
	"filter bar": ".sapUiMdcFilterBarBase"
};

/**
 * A UI5 popup (dialog, popover) still opening: UI5 marks it until it has opened, on a timer. Until
 * then it blocks keys in it and moves the focus into it afterwards, so steps wait for it to be done.
 */
const OPENED = ":not(.sapUiPopupInitial)";

/** Areas outside the page content: popups, found anywhere in the document, once they have opened. */
const POPUP_AREAS = {
	dialog: `.sapMDialog:visible${OPENED}, [role=dialog]:visible${OPENED}, [role=alertdialog]:visible${OPENED}`,
	popover: `.sapMPopover:visible${OPENED}`,
	"message toast": ".sapMMessageToast",
	"message popover": `.sapMMsgPopover:visible${OPENED}, .sapMMsgView:visible`
};

const ALIASES = { header: "page header", footer: "page footer", content: "page content", "table header": "table toolbar" };

/** Roles of regions that can be named by their title: `at the "Shipping address"`. */
const REGION_ROLES = ["dialog", "alertdialog", "region", "group", "toolbar", "form", "navigation", "grid", "list",
	"listbox", "tablist", "banner", "contentinfo", "complementary", "tabpanel"];

/**
 * Open dialogs and popovers; an input's picker list (Select, ComboBox, suggestions) does not count.
 * A closing dialog loses sapMDialogOpen at once but stays in the DOM, fading out, for about 300 ms.
 * One still opening does not count yet either (see OPENED).
 */
export const OPEN_POPUPS = `.sapMDialog.sapMDialogOpen:visible${OPENED}, .sapMPopover:visible:not(.sapMSltPicker)${OPENED}, ` +
	`.sapMMsgPopover:visible${OPENED}`;

export class Areas {
	/** Selectors of the page areas, e.g. for asking which area an element is in. */
	static PAGE_AREAS = PAGE_AREAS;
	/** Selectors of the popup areas (with Playwright's :visible), e.g. for the recorder. */
	static POPUP_AREAS = POPUP_AREAS;
	/** Short names for areas: "footer" means "page footer". */
	static ALIASES = ALIASES;

	/**
	 * More selectors for areas, through `extend`: a new name, or more controls for a known one.
	 * @param {Record<string, string>} areas  name -> CSS selector, inside the page
	 * @param {Record<string, string>} popups  name -> CSS selector, anywhere in the document
	 */
	static add(areas = {}, popups = {}) {
		const merge = (into, name, selector) => {
			const known = into[name]?.split(", ") ?? [];
			into[name] = [...new Set([...known, ...selector.split(", ")])].join(", ");
		};
		Object.entries(areas).forEach(([name, selector]) => merge(PAGE_AREAS, name, selector));
		Object.entries(popups).forEach(([name, selector]) => merge(POPUP_AREAS, name, selector));
	}

	/** All area names steps know. */
	static names() {
		return ["page", "view", ...Object.keys(PAGE_AREAS), ...Object.keys(POPUP_AREAS), ...Object.keys(ALIASES)];
	}

	/**
	 * The visible area with this name inside `within`. Known names ("page footer", "dialog",
	 * "table toolbar" ...) map to UI5 page parts and match all their visible elements (a page
	 * has a header and a sub-header); any other name is the title of a region, toolbar, dialog ...
	 * @returns {Promise<import("@playwright/test").Locator>}
	 */
	static async find(page, within, name, { timeout = DEFAULT_TIMEOUT } = {}) {
		const known = Areas.#known(page, within, name.trim().toLowerCase());
		if (known) {
			return Finder.all([known], { timeout, what: `area "${name}"` });
		}
		const byTitle = [
			...REGION_ROLES.map((role) => within.getByRole(role, { name, exact: true })),
			...REGION_ROLES.map((role) => within.getByRole(role, { name }))
		];
		return Finder.first(byTitle, { timeout, what: `area "${name}"` });
	}

	static #known(page, within, key) {
		key = ALIASES[key] || key;
		if (key === "page") {
			return within;
		}
		if (key === "view") {
			return within.locator(".sapUiView").first();
		}
		if (POPUP_AREAS[key]) {
			return page.locator(POPUP_AREAS[key]).last();
		}
		return PAGE_AREAS[key] ? within.locator(PAGE_AREAS[key]) : null;
	}
}

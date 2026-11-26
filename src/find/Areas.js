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
	form: ".sapUiForm, .sapUiSimpleForm, [role=form]"
};

/** Areas outside the page content: popups, found anywhere in the document. */
const POPUP_AREAS = {
	dialog: ".sapMDialog:visible, [role=dialog]:visible, [role=alertdialog]:visible",
	popover: ".sapMPopover:visible",
	"message toast": ".sapMMessageToast",
	"message popover": ".sapMMsgPopover:visible, .sapMMsgView:visible"
};

const ALIASES = { header: "page header", footer: "page footer", content: "page content", "table header": "table toolbar" };

/** Roles of regions that can be named by their title: `at the "Shipping address"`. */
const REGION_ROLES = ["dialog", "alertdialog", "region", "group", "toolbar", "form", "navigation", "grid", "list",
	"listbox", "tablist", "banner", "contentinfo", "complementary", "tabpanel"];

/**
 * Open dialogs and popovers; an input's picker list (Select, ComboBox, suggestions) does not count.
 * A closing dialog loses sapMDialogOpen at once but stays in the DOM, fading out, for about 300 ms.
 */
export const OPEN_POPUPS = ".sapMDialog.sapMDialogOpen:visible, .sapMPopover:visible:not(.sapMSltPicker), .sapMMsgPopover:visible";

export class Areas {
	/** Selectors of the page areas, e.g. for asking which area an element is in. */
	static PAGE_AREAS = PAGE_AREAS;
	/** Selectors of the popup areas (with Playwright's :visible), e.g. for the recorder. */
	static POPUP_AREAS = POPUP_AREAS;
	/** Short names for areas: "footer" means "page footer". */
	static ALIASES = ALIASES;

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

// <area>: the name in `at the "page footer"` and `I look at the "dialog"`. A known name stands for CSS
// selectors of UI5 page parts; any other name is the title of a region, toolbar, dialog ...
//
// Data only. The class that finds an area on a page is src/find/Areas.js; `extend({ areas, popupAreas })`
// adds to PAGE_AREAS and POPUP_AREAS. steps.json lists the names under "areas".

/**
 * Areas inside the page, as CSS selectors, across UI5 page controls: sap.m.Page, sap.f.DynamicPage
 * (also semantic pages), sap.uxap.ObjectPageLayout, sap.tnt.ToolPage, plus ARIA landmarks.
 * @type {Record<string, string>}
 */
export const PAGE_AREAS = {
	"page header": ".sapFDynamicPageTitleWrapper, .sapFDynamicPageHeader, .sapMPageHeader, .sapMPageSubHeader, " +
		".sapUxAPObjectPageHeaderTitle, .sapUxAPObjectPageHeaderContent, .sapMSemanticPageHeader, .sapTntToolPageHeader, " +
		"[role=banner]",
	"page title": ".sapFDynamicPageTitleWrapper, .sapMPageHeader, .sapUxAPObjectPageHeaderTitle, [role=banner]",
	// a DynamicPage's footer floats: its container has no height, only the bar in it is visible
	"page footer": ".sapFDynamicPageFooter, .sapFDynamicPageActualFooterControl, .sapMPageFooter, " +
		".sapMSemanticPageFooter, .sapUxAPObjectPageFooter, [role=contentinfo]",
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
export const OPENED = ":not(.sapUiPopupInitial)";

/**
 * Areas outside the page content: popups, found anywhere in the document, once they have opened.
 * @type {Record<string, string>}
 */
export const POPUP_AREAS = {
	dialog: `.sapMDialog:visible${OPENED}, [role=dialog]:visible${OPENED}, [role=alertdialog]:visible${OPENED}`,
	popover: `.sapMPopover:visible${OPENED}`,
	"message toast": ".sapMMessageToast",
	"message popover": `.sapMMsgPopover:visible${OPENED}, .sapMMsgView:visible`
};

/** Areas that are not selectors: the whole page (or the area looked at), and the UI5 view. */
export const SPECIAL_AREAS = ["page", "view"];

/** Short names: "footer" means "page footer". */
export const AREA_ALIASES = { header: "page header", footer: "page footer", content: "page content", "table header": "table toolbar" };

/**
 * ARIA roles of regions that can be named by their title: `at the "Shipping address"`.
 * @type {import("./kind.js").AriaRole[]}
 */
export const REGION_ROLES = ["dialog", "alertdialog", "region", "group", "toolbar", "form", "navigation", "grid", "list",
	"listbox", "tablist", "banner", "contentinfo", "complementary", "tabpanel"];

/**
 * Open dialogs and popovers, where steps look without a location; an input's picker list (Select,
 * ComboBox, suggestions) does not count. A closing dialog loses sapMDialogOpen at once but stays in
 * the DOM, fading out, for about 300 ms; a closing popover gets sapMPopoverOpacityTransition (its fade
 * out). One still opening does not count yet either (see OPENED).
 */
export const OPEN_POPUPS = `.sapMDialog.sapMDialogOpen:visible${OPENED}, ` +
	`.sapMPopover:visible:not(.sapMSltPicker):not(.sapMPopoverOpacityTransition)${OPENED}, ` +
	`.sapMMsgPopover:visible${OPENED}`;

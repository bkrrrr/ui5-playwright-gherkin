// What a user can see about an element, read from the DOM only: the control it belongs to,
// the names it goes by, where it is. Runs in the page (`element.evaluate(facts, options)`), so it
// is self-contained: no imports, no closures. Like the steps, it never asks UI5.
//
// It also marks the control (data-ui5g-record), so a sentence can be checked: does it find this
// element? The recorder removes the mark again.

/**
 * @param {Element} node  where the user acted (any element inside a control)
 * @param {{ roles: string[], areas: Record<string, string>, regionRoles: string[], mark: string }} options
 */
export function facts(node, { roles, areas, regionRoles, mark }) {
	// the node's own document, not `document`: a driver may run this outside the app's window
	const doc = node.ownerDocument;
	const IMPLICIT = {
		BUTTON: "button", SELECT: "combobox", TEXTAREA: "textbox", TR: "row", LI: "listitem", OPTION: "option",
		H1: "heading", H2: "heading", H3: "heading", H4: "heading", H5: "heading", H6: "heading", IMG: "img"
	};
	const INPUT_TYPES = { checkbox: "checkbox", radio: "radio", search: "searchbox", number: "spinbutton", range: "slider",
		button: "button", submit: "button", reset: "button" };
	const roleOf = (el) => {
		const explicit = el.getAttribute("role");
		if (explicit && explicit !== "none" && explicit !== "presentation") return explicit.split(/\s+/)[0];
		if (el.tagName === "A" && el.hasAttribute("href")) return "link";
		if (el.tagName === "INPUT") return INPUT_TYPES[el.type] ?? (el.type === "hidden" ? "" : "textbox");
		return IMPLICIT[el.tagName] ?? "";
	};
	// soft hyphens and zero-width spaces: where the app may break a word (a launchpad tile's title), not
	// part of its name: "Man\u00ADage Travels" is "Manage Travels"
	const clean = (s) => String(s ?? "").replace(/[\u00AD\u200B]/g, "").replace(/\s+/g, " ").trim();
	const textOf = (el) => clean(el?.innerText ?? el?.textContent);
	const byIds = (ids) => clean(String(ids ?? "").split(/\s+/).map((id) => doc.getElementById(id)).filter(Boolean)
		.map(textOf).join(" "));
	// hidden: aria-hidden, not rendered, or text only for screen readers (clipped to a pixel)
	const isHidden = (el) => {
		if (el.closest("[aria-hidden=true]") || !el.getClientRects().length) return true;
		const r = el.getBoundingClientRect();
		return r.width <= 1 && r.height <= 1;
	};

	// The control: the nearest element (from the node outwards) with a role the steps know
	// A select box may carry its role on a hidden helper next to what the user clicks (sap.m.Select:
	// the visible text has no role, its sibling <div role="combobox"> has): an element without a
	// role whose direct child is a combobox stands for that combobox.
	let control = node.nodeType === 1 ? node : node.parentElement;
	for (let el = control; el && el !== doc.body; el = el.parentElement) {
		if (roles.includes(roleOf(el))) {
			control = el;
			break;
		}
		const helper = !roleOf(el) && el.querySelector(":scope > [role=combobox]");
		if (helper) {
			control = helper;
			break;
		}
	}
	const role = roleOf(control);

	// Names a user may use for it, most specific first
	const labels = [...(/** @type {HTMLInputElement} */ (control).labels ?? [])].map(textOf);
	if (control.id) labels.push(...[...doc.querySelectorAll("label")].filter((l) => l.htmlFor === control.id).map(textOf));
	const rowRoles = ["row", "listitem", "treeitem", "option"];
	const isRow = rowRoles.includes(role) && !!control.querySelector("[role=gridcell], td, [role=cell]");
	// The texts in a row's cells, each on its own: a cell may hold several (a title and an ID),
	// and the steps match a row by text it contains, not by text joined across elements.
	const textsIn = (cell) => {
		const leaves = [...cell.querySelectorAll("*")].filter((el) => !el.children.length && !isHidden(el)).map(textOf);
		return leaves.length ? leaves : [textOf(cell)];
	};
	const cellsOf = (row) => [...row.querySelectorAll("[role=gridcell], td, [role=cell]")]
		.filter((cell) => !isHidden(cell)).flatMap(textsIn).filter(Boolean);
	const isCell = ["gridcell", "cell"].includes(role);
	const names = isRow ? cellsOf(control) : isCell ? textsIn(control) : [
		control.getAttribute("aria-label"),
		byIds(control.getAttribute("aria-labelledby")),
		...labels,
		control.getAttribute("title"),
		// the first line a user reads (a tile's title, before its subtitle and footer)
		String(/** @type {HTMLElement} */ (control).innerText ?? "").split("\n").map(clean).find(Boolean),
		textOf(control),
		control.getAttribute("placeholder"),
		control.getAttribute("alt")
	];

	// Where it is: the known areas around it, regions by their title, the row it is in
	const inAreas = Object.entries(areas).filter(([, selector]) => control.closest(selector)).map(([name]) => name);
	const regions = [];
	for (let el = control.parentElement; el && el !== doc.body; el = el.parentElement) {
		if (regionRoles.includes(roleOf(el))) {
			const title = clean(el.getAttribute("aria-label")) || byIds(el.getAttribute("aria-labelledby"));
			if (title) regions.push(title);
		}
	}
	const row = isRow ? null : control.closest("[role=row], tr, [role=listitem]");
	const rowCells = row && !row.querySelector("th, [role=columnheader]") ? cellsOf(row) : [];

	control.setAttribute(mark, "");
	const unique = (list) => [...new Set(list.map(clean).filter((s) => s && s.length <= 80))];
	return {
		role,
		names: unique(names),
		// a tile (sap.m GenericTile / StandardTile) is what the steps call `the tile`
		isTile: !!control.closest(".sapMGT, .sapMTile"),
		isInput: ["textbox", "combobox", "searchbox", "spinbutton", "slider"].includes(role),
		isRow,
		areas: inAreas,
		regions: unique(regions),
		rowCells: unique(rowCells),
		value: "value" in control ? String(control.value ?? "") : ""
	};
}

// <kind>: the word in `the button "Save"`, `the 2. row`, `a dialog`. Each kind stands for ARIA roles;
// text kinds ("text", "label") mean any visible text. An unknown kind is tried as an ARIA role.
//
// Data only. The class that finds a kind on a page is src/find/Kind.js; `extend({ kinds })` adds to
// KIND_ROLES. steps.json lists them under "kinds".

/** @typedef {Parameters<import("@playwright/test").Locator["getByRole"]>[0]} AriaRole */

/**
 * Kinds as a step writes them, and the ARIA roles they stand for, the most likely first.
 * @type {Record<string, AriaRole[]>}
 */
export const KIND_ROLES = {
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

/** Kinds that mean "any visible text", not a particular control: `the text "Saved"`. */
export const TEXT_KINDS = ["text", "label", "message", "value", "status"];

/** Kinds of popups: without a location they are looked for on the whole page, not in the scope. */
export const POPUP_KINDS = ["dialog", "popover", "alertdialog"];

/** Kinds counted as table or list rows: `I should see 3 rows` counts what the table reports. */
export const ROW_KINDS = ["row", "item", "listitem"];

/** Kinds that name a user input; `the 2. input` in `I write "x" into` counts inputs only. */
export const INPUT_KINDS = ["input", "field"];

/** ARIA roles of the inputs a field is found among (by label, accessible name, placeholder). */
export const INPUT_ROLES = /** @type {AriaRole[]} */ (["textbox", "combobox", "searchbox", "spinbutton", "slider"]);

/** Elements a user can type into (writing waits for one of these, not a tile with that label). */
export const TYPEABLE_SELECTOR = "input, textarea, [contenteditable=true], " +
	INPUT_ROLES.map((role) => `[role=${role}]`).join(", ");

/**
 * The other way round, for the recorder: an element's ARIA role and the kinds a recorded step may use
 * for it, the most natural first.
 * @type {Record<string, string[]>}
 */
export const ROLE_KINDS = {
	button: ["button"], menuitem: ["button", "menuitem"], link: ["link"], tab: ["tab"], checkbox: ["checkbox"],
	radio: ["radio"], switch: ["switch"], textbox: ["input"], searchbox: ["searchfield", "input"],
	combobox: ["select", "combobox", "input"], spinbutton: ["input"], slider: ["slider"], option: ["option"],
	row: ["row"], listitem: ["item", "row"], treeitem: ["node", "row"], gridcell: ["cell"], heading: ["title"],
	img: ["image"], dialog: ["dialog"],
	// messages (a toast is role "alert") read as text: `the text "Saved" at the "message toast"`
	alert: ["text"], status: ["text"]
};

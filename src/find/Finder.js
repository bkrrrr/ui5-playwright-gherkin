// Finding one element among ranked candidates (Locators, best first), the way a user would mean it.
//
// Rule of this package: we never call into UI5 (no sap.ui.getCore(), no RecordReplay, no OPA).
// Elements are found like a user finds them: by ARIA role, accessible name, label and text.

/** @typedef {import("@playwright/test").Locator} Locator */

/**
 * Options of every find: how long to wait, and whether several matches are an error.
 * @typedef {object} FindOptions
 * @property {number} [timeout]   ms to wait for it to show (default DEFAULT_TIMEOUT)
 * @property {boolean} [strict]   fail when the best candidate matches several elements (actions use it,
 *   so they never act on a guess)
 */

/** How long a find waits for its element to show, in ms. */
export const DEFAULT_TIMEOUT = 10_000;
/** How long two matches may last before a strict step calls them ambiguous. */
const AMBIGUITY_GRACE = 2_000;
/** How long a partial match must be the best one before it counts (the exact one may still render). */
const PARTIAL_GRACE = 1_000;
/**
 * ...but only while the page is still being drawn: once its DOM has not changed for this long, nothing
 * better comes, and a partial match counts at once.
 */
const DRAWN = 200;
const PARTIAL = Symbol("partial");
/** How often a find looks again while its element is not there yet, in ms. */
const POLL = 50;
/**
 * On a found locator: what describeMatches() saw of it (standsIn, inRow ...), so the action that
 * follows needs not ask the page again.
 */
export const MATCH = Symbol.for("ui5-playwright-gherkin.match");

export class Finder {
	/**
	 * Polls candidate locators in priority order (exact name, part of the name, containing
	 * text ...) and returns the first visible match. Lets steps say `the button "Save"`
	 * without caring whether UI5 exposes the text as accessible name, tooltip or text.
	 *
	 * strict: the best candidate must match one element; when it matches several (two
	 * "Delete" buttons) this fails and says how to pick one, instead of acting on a guess.
	 * explain: async () => string, added to the "not found" message (what is visible instead).
	 *
	 * @param {Locator[]} candidates  best first; mark the weaker ones with asPartialMatch()
	 * @param {FindOptions & { what?: string, explain?: () => Promise<string> }} [options]
	 *   what: how errors name it (`button "Save"`)
	 * @returns {Promise<Locator>}
	 * @example
	 *   const save = await Finder.findOne([
	 *     root.getByRole("button", { name: "Save", exact: true }),
	 *     ...Finder.asPartialMatch([root.getByRole("button", { name: "Save" })])
	 *   ], { what: 'button "Save"', strict: true });
	 */
	static async findOne(candidates, { timeout = DEFAULT_TIMEOUT, what = "element", strict = false, explain } = {}) {
		const deadline = Date.now() + timeout;
		let ambiguousSince = 0;
		let partialSince = 0;
		do {
			let wait = false;
			let hiddenOnly = null;
			// One after the other, best first, until one decides; those without a match are skipped in one go
			// (firstWithMatches), so a find that lands on a late candidate (a text) asks little more than one.
			for (let i = 0; i < candidates.length; i = await firstWithMatches(candidates, i + 1)) {
				const { visible, matches } = await lookAt(candidates[i]);
				if (!matches.length) {
					continue;
				}
				const meant = matches.filter((m) => !m.hidden && !m.contained);
				if (!meant.length) {
					hiddenOnly ||= visible; // only aria-hidden matches: helpers, unless nothing else matches
					continue;
				}
				if (candidates[i][PARTIAL]) {
					// Only part of the text matches ("Travel" in "Travel Status"): while the page is
					// still being drawn the exact one may appear, so give it a moment.
					partialSince ||= Date.now();
					const drawing = meant[0].unchanged < DRAWN;
					if (drawing && Date.now() - partialSince < PARTIAL_GRACE && Date.now() < deadline) {
						wait = true;
						break;
					}
				}
				if (strict && meant.length > 1 && !oneField(meant)) {
					// Briefly twice while UI5 renders anew or an old view leaves: wait that out.
					ambiguousSince ||= Date.now();
					if (Date.now() - ambiguousSince < AMBIGUITY_GRACE && Date.now() < deadline) {
						wait = true;
						break;
					}
					throw new Error(ambiguous(what, meant));
				}
				return Object.assign(visible.nth(meant[0].index), { [MATCH]: meant[0] });
			}
			if (!wait && hiddenOnly) {
				// Shown but hidden from screen readers, which get the text another way: sap.ui.table's
				// group headers ("Airline: SW"). A user sees it, so it counts.
				return hiddenOnly.first();
			}
			if (!wait) {
				ambiguousSince = 0;
			}
			await sleep(POLL);
		} while (Date.now() < deadline);
		const hint = explain ? await explain().catch(() => "") : "";
		throw new Error(`${what} not found (waited ${timeout} ms).${hint ? " " + hint : ""}`);
	}

	/**
	 * Marks locators that match only part of a text: findOne() takes them only when nothing better
	 * shows up within a second.
	 * @param {Locator[]} locators
	 * @returns {Locator[]}  the same locators, marked
	 */
	static asPartialMatch(locators) {
		return locators.map((locator) => Object.assign(locator, { [PARTIAL]: true }));
	}

	/**
	 * Like findOne(), but returns all visible matches of the first candidate that has any.
	 * @param {Locator[]} candidates
	 * @param {{ timeout?: number, what?: string }} [options]
	 * @returns {Promise<Locator>}
	 */
	static async findAll(candidates, { timeout = DEFAULT_TIMEOUT, what = "element" } = {}) {
		const deadline = Date.now() + timeout;
		do {
			for (const candidate of candidates) {
				const visible = candidate.locator("visible=true");
				if (await visible.count()) {
					return visible;
				}
			}
			await sleep(POLL);
		} while (Date.now() < deadline);
		throw new Error(`${what} not found (waited ${timeout} ms).`);
	}

	/**
	 * Is any candidate visible right now? Does not wait.
	 * @param {Locator[]} candidates
	 */
	static async isAnyVisible(candidates) {
		for (const candidate of candidates) {
			if (await candidate.locator("visible=true").count()) {
				return true;
			}
		}
		return false;
	}

	/**
	 * For error messages: names of visible elements of these roles (any visible text when no
	 * roles), closest to the wanted text first: `Visible buttons: "Save", "Send" ...`.
	 * @param {Locator} root
	 * @param {import("../vocabulary/kind.js").AriaRole[]} roles
	 * @param {string} [wanted]
	 * @returns {Promise<string>}
	 */
	static async visibleNames(root, roles, wanted = "") {
		const locator = roles.length
			? roles.map((role) => root.getByRole(role)).reduce((a, b) => a.or(b))
			: root.locator("button, a, label, span, div").filter({ hasText: /\S/ });
		const names = await locator.locator("visible=true").evaluateAll((els) => els.slice(0, 300)
			.map((el) => (el.getAttribute("aria-label") || /** @type {HTMLElement} */ (el).innerText || el.getAttribute("title") || "").replace(/\s+/g, " ").trim())
			.filter((name) => name && name.length < 80)).catch(() => []);
		const unique = [...new Set(names)];
		const target = wanted.toLowerCase();
		unique.sort((a, b) => distance(a.toLowerCase(), target) - distance(b.toLowerCase(), target));
		const kind = roles.length ? roles.join("/") + "s" : "texts";
		return unique.length
			? `Visible ${kind}: ${unique.slice(0, 12).map((n) => `"${n}"`).join(", ")}`
			: `No visible ${kind} here.`;
	}
}

/**
 * The first of candidates[from...] that has a visible match, up to the first partial one (then that one): with
 * more than a few left, the exact ones asked at once (one query, in which the page works out each element's
 * accessible name once for all of them), then halved down to the first. Asked one by one instead, each candidate
 * costs a round trip, and each name asked for makes the page work out the names again. Partial ones are asked one
 * by one: a part of a name matches names of everything (310 ms on a page with a list), which only the last resort
 * should cost. The page may change meanwhile: lookAt() tells.
 * @param {Locator[]} candidates
 * @param {number} from
 */
async function firstWithMatches(candidates, from) {
	const anyVisible = (lo, hi) => candidates.slice(lo, hi).reduce((a, b) => a.or(b)).locator("visible=true").count()
		.catch(() => 1); // the page navigates: let lookAt() see
	const partial = candidates.findIndex((candidate, i) => i >= from && candidate[PARTIAL]);
	let lo = from;
	let hi = partial < 0 ? candidates.length : partial;
	if (hi - lo <= 3) {
		// a few left: asking them in turn costs no more than asking them together and halving
		return lo;
	}
	if (!await anyVisible(lo, hi)) {
		return hi;
	}
	while (hi - lo > 1) {
		const mid = (lo + hi) >> 1;
		if (await anyVisible(lo, mid)) {
			hi = mid;
		} else {
			lo = mid;
		}
	}
	return lo;
}

/**
 * The visible matches of a candidate, described (describeMatches): one query, one round trip.
 * @param {Locator} candidate
 * @param {number} [nth]  only the nth (0-based) match
 */
export async function lookAt(candidate, nth) {
	const visible = candidate.locator("visible=true");
	const matches = await visible.evaluateAll(describeMatches, nth).catch((error) => {
		// the page navigates (a click before this step): nothing to see yet, look again
		if (/context was destroyed|navigat|Target closed|detached/i.test(error.message)) {
			return [];
		}
		throw error;
	});
	const seen = Date.now();
	return { visible, matches: matches.map((match) => ({ ...match, seen })) };
}

/**
 * What a user makes of matching elements, worked out in the page in one go. hidden: hidden from
 * assistive technology (UI5 keeps aria-hidden helper inputs next to its controls); contained: inside
 * another match (a label inside its button counts once); standsIn and point: where a click goes (below),
 * for the first few not inside another.
 * Self-contained: it runs in the page.
 * @param {Element[]} els
 * @param {number | { scroll: true }} [nth]  only the nth (0-based) of them: none when there are fewer. scroll:
 *   the first scrolled into view first (where a click on it lands shows only then), in the same round trip
 */
export function describeMatches(els, nth) {
	const offset = typeof nth === "number" ? nth : 0;
	if (typeof nth === "number") {
		els = els.slice(nth, nth + 1);
	} else if (nth?.scroll) {
		els[0]?.scrollIntoView({ block: "center", inline: "center" });
	}
	const shown = els.filter((el) => !el.closest("[aria-hidden=true]"));
	// unchanged: ms since the page's DOM last changed (as uiState in page/Waiting.js notes it)
	const page = /** @type {any} */ (els[0]?.ownerDocument.defaultView);
	if (page && !page.__ui5Drawn) {
		page.__ui5Drawn = { at: Date.now() };
		new page.MutationObserver(() => {
			page.__ui5Drawn.at = Date.now();
		}).observe(page.document, { subtree: true, childList: true, characterData: true });
	}
	const unchanged = page ? Date.now() - page.__ui5Drawn.at : 0;
	// Where a click goes: standsIn, the element only stands in for its UI5 control (see find/click.js;
	// null: outside the window, not known); point, the element's centre in the window when a click
	// there would reach it, enabled, in the top frame: a mouse click there is what Playwright's click
	// would do after its checks.
	const look = (el) => {
		// a part of a control (a control's root is clicked as it is)
		const control = el.hasAttribute("data-sap-ui") ? null : el.closest("[data-sap-ui]");
		const view = el.ownerDocument.defaultView;
		if (control && (el.matches(".sapUiPseudoInvisibleText, .sapUiInvisibleText") || view.getComputedStyle(el).opacity === "0")) {
			return { standsIn: true }; // invisible
		}
		const box = el.getBoundingClientRect();
		if (!box.width || !box.height) {
			return { standsIn: false };
		}
		// covered by another part of the same control (a Select's text over its combobox); outside the
		// window nothing is hit: unknown (null) until it is scrolled into view
		const x = box.left + box.width / 2;
		const y = box.top + box.height / 2;
		if (x < 0 || y < 0 || x >= view.innerWidth || y >= view.innerHeight) {
			return { standsIn: control ? null : false };
		}
		const hit = el.ownerDocument.elementFromPoint(x, y);
		const reached = !!hit && (hit === el || el.contains(hit));
		const enabled = !el.matches(":disabled") && !el.closest("[aria-disabled=true]");
		return {
			standsIn: !!control && !!hit && !reached && control.contains(hit),
			point: reached && enabled && view === view.top ? { x, y } : undefined
		};
	};
	let checked = 0;
	return els.map((el, index) => {
		const hidden = !shown.includes(el);
		const contained = !hidden && shown.some((other) => other !== el && other.contains(el));
		return {
			index: index + offset,
			hidden,
			contained,
			name: (/** @type {HTMLElement} */ (el).innerText || el.getAttribute("aria-label") ||
				/** @type {HTMLInputElement} */ (el).value || "").replace(/\s+/g, " ").trim().slice(0, 40),
			input: el.matches("input, textarea, [role=textbox], [role=combobox]"),
			labelledBy: el.getAttribute("aria-labelledby") ?? "",
			inRow: !!el.closest("[role=row]"),
			// for select: a ComboBox opens its list on F4 (a click in its text does not), a MultiComboBox
			// keeps it open; the popup an option is in
			comboBox: el.closest(".sapMMultiComboBox") ? "multi" : el.closest(".sapMComboBox") ? "single" : "",
			popup: el.closest(".sapMPopover, .sapMDialog, .sapMSltPicker")?.id ?? "",
			// its id, when it finds just this element in the top window: an action may use it (Ui5Page.write)
			id: el.id && el.ownerDocument.defaultView === el.ownerDocument.defaultView.top &&
				el.ownerDocument.getElementById(el.id) === el ? el.id : "",
			unchanged,
			...(!contained && checked++ < 3 ? look(el) : { standsIn: false })
		};
	});
}

/**
 * Inputs labelled by one and the same label are one field: an amount and its currency, a from-to
 * range. The label names the field, so a step means its first input ("Booking Fee" is the amount).
 */
function oneField(matches) {
	const [first] = matches;
	return first.input && first.labelledBy !== "" &&
		matches.every((m) => m.input && m.labelledBy === first.labelledBy);
}

function ambiguous(what, matches) {
	const names = matches.slice(0, 6).map((m) => `"${m.name}"`).join(", ");
	return `${what} is ambiguous: ${matches.length} visible elements match (${names}). Say which one: add a location ` +
		`(at the "<area>", in the 2. row, in the row "<text>") or a position (the 2. <word>).`;
}

/** Edit distance, with a bonus for containing the wanted text, for "did you mean". */
function distance(a, b) {
	if (b && a.includes(b)) {
		return a.length - b.length;
	}
	const row = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (let i = 1; i <= a.length; i++) {
		let previous = row[0];
		row[0] = i;
		for (let j = 1; j <= b.length; j++) {
			const next = row[j];
			row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
			previous = next;
		}
	}
	return row[b.length] + 100;
}

/** @param {number} ms */
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

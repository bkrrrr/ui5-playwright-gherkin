// <target>: what a step acts on or checks. Every target works with every verb and location:
//
//   the button "Save"     KindWithText     a control of a kind with that text or label
//   the 2. row            KindAtPosition   the n-th visible one of a kind
//   "Save"                AnyWithText      anything with that text or label
//   a dialog / an option  AnyOfKind        any one of a kind (only for seeing and not seeing)
//
// Every target class has the same shape, so a step never asks which one it got:
//   static expression            its Cucumber expression, put where a sentence says <target>
//   static fromArgs(values)      the target from the expression's values
//   toString()                   as written in a step: `the button "Save"`
//   find(root, options)          the element it means, inside root
//   findField(root, options)     the input it means (by label): `I write "x" into <target>`
//   isVisibleIn(root)            is it visible right now?

import { Field } from "../find/Field.js";
import { Finder } from "../find/Finder.js";
import { Kind } from "../find/Kind.js";

/** @typedef {import("@playwright/test").Locator} Locator */
/** @typedef {import("../find/Finder.js").FindOptions} FindOptions */
/** @typedef {FindOptions & { editable?: boolean }} FieldOptions */

/**
 * A step string: "..." with \ and " escaped, as Cucumber's {string} reads it.
 * @param {string} text
 */
export const quote = (text) => `"${String(text).replace(/\\/g, "\\\\").replace(/"/g, "\\\"")}"`;

/** Roles a bare text (`I press "Save"`) means first, before labels and any text. */
const ROLES_OF_A_TEXT = ["button", "link", "tab", "menuitem", "option", "checkbox", "radio"];

/** `the button "Save"`: a control of a kind with that text or label. */
export class KindWithText {
	static expression = "the {word} {string}";
	/** @param {[string, string]} values */
	static fromArgs([kind, text]) {
		return new KindWithText(Kind.of(kind), text);
	}

	/**
	 * @param {Kind} kind
	 * @param {string} text
	 */
	constructor(kind, text) {
		this.kind = kind;
		this.text = text;
	}

	toString() {
		return `the ${this.kind.name} ${quote(this.text)}`;
	}

	/** @param {Locator} root @param {FindOptions} [options] */
	find(root, options = {}) {
		return this.kind.find(root, this.text, options);
	}

	/**
	 * The input labelled with the text (the kind is not checked).
	 * @param {Locator} root @param {FieldOptions} [options]
	 */
	findField(root, options = {}) {
		return Field.find(root, this.text, options);
	}

	/** @param {Locator} root */
	isVisibleIn(root) {
		return Finder.isAnyVisible(this.kind.candidates(root, this.text));
	}
}

/** `the 2. row`: the n-th visible one of a kind. A position is never ambiguous: `strict` does not apply. */
export class KindAtPosition {
	static expression = "the {int}. {word}";
	/** @param {[number, string]} values */
	static fromArgs([position, kind]) {
		return new KindAtPosition(position, Kind.of(kind));
	}

	/**
	 * @param {number} position  1-based
	 * @param {Kind} kind
	 */
	constructor(position, kind) {
		this.position = position;
		this.kind = kind;
	}

	toString() {
		return `the ${this.position}. ${this.kind.name}`;
	}

	/** @param {Locator} root @param {FindOptions} [options] */
	find(root, { timeout } = {}) {
		return this.kind.findNth(root, this.position, timeout ? { timeout } : {});
	}

	/** `the 2. input` counts inputs only. @param {Locator} root @param {FieldOptions} [options] */
	findField(root, { timeout } = {}) {
		const kind = this.kind.isInput ? Kind.of("input") : this.kind;
		return kind.findNth(root, this.position, timeout ? { timeout } : {});
	}

	/** @param {Locator} root */
	isVisibleIn(root) {
		return this.kind.findNth(root, this.position, { timeout: 1 }).then(() => true, () => false);
	}
}

/** `"Save"`: anything a user could mean by a text: a control with that name, a label, or text. */
export class AnyWithText {
	static expression = "{string}";
	/** @param {[string]} values */
	static fromArgs([text]) {
		return new AnyWithText(text);
	}

	/** @param {string} text */
	constructor(text) {
		this.text = text;
	}

	toString() {
		return quote(this.text);
	}

	/**
	 * Best first: a control named exactly so, a label, a text; then in part.
	 * @param {Locator} root
	 * @returns {Locator[]}
	 */
	candidates(root) {
		const namedExactly = (role) => root.getByRole(role, { name: this.text, exact: true });
		return [
			...ROLES_OF_A_TEXT.map(namedExactly),
			root.getByLabel(this.text, { exact: true }),
			root.getByText(this.text, { exact: true }),
			...Finder.asPartialMatch([root.getByRole("button", { name: this.text }), root.getByText(this.text)])
		];
	}

	/** @param {Locator} root @param {FindOptions} [options] */
	find(root, options = {}) {
		return Finder.findOne(this.candidates(root), {
			what: String(this), explain: () => Finder.visibleNames(root, [], this.text), ...options
		});
	}

	/** @param {Locator} root @param {FieldOptions} [options] */
	findField(root, options = {}) {
		return Field.find(root, this.text, options);
	}

	/** @param {Locator} root */
	isVisibleIn(root) {
		return Finder.isAnyVisible(this.candidates(root));
	}
}

/** `a dialog`, `an option`: any one of a kind; for seeing and not seeing. */
export class AnyOfKind extends KindAtPosition {
	static expression = "a/an {word}";
	/** @param {[string]} values */
	static fromArgs([kind]) {
		return new AnyOfKind(1, Kind.of(kind));
	}

	toString() {
		return `a ${this.kind.name}`;
	}
}

/** The targets every verb takes. */
export const TARGETS = [KindWithText, KindAtPosition, AnyWithText];

/** The targets of seeing and not seeing: also `a dialog`. */
export const SEEABLE_TARGETS = [...TARGETS, AnyOfKind];

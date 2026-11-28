// What a step acts on or checks. Every target works with every verb and location:
//
//   the button "Save"     NamedTarget     a kind of control with that text or label
//   the 2. row            PositionTarget  the n-th visible one of a kind
//   "Save"                TextTarget      anything with that text or label
//   a dialog / an option  AnyTarget       any one of a kind (only for seeing and not seeing)

import { ControlKind } from "../find/ControlKind.js";
import { Field } from "../find/Field.js";
import { Finder } from "../find/Finder.js";

export class NamedTarget {
	static expression = "the {word} {string}";
	static fromArgs([word, text]) {
		return new NamedTarget(ControlKind.of(word), text);
	}

	constructor(kind, text) {
		this.kind = kind;
		this.text = text;
	}

	toString() {
		return `${this.kind.word} "${this.text}"`;
	}

	/** input: find a user input by its label instead (`I write "x" into the input "Name"`). */
	async resolve(root, { input = false, ...options } = {}) {
		return input ? Field.find(root, this.text, options) : this.kind.find(root, this.text, options);
	}

	async isVisibleIn(root) {
		return Finder.anyVisible(this.kind.candidates(root, this.text));
	}
}

export class PositionTarget {
	static expression = "the {int}. {word}";
	static fromArgs([n, word]) {
		return new PositionTarget(n, ControlKind.of(word));
	}

	constructor(n, kind) {
		this.n = n;
		this.kind = kind;
	}

	toString() {
		return `${this.n}. ${this.kind.word}`;
	}

	/** A position is never ambiguous, so `strict` does not apply. */
	async resolve(root, { input = false, timeout } = {}) {
		const kind = input && /^(input|field)$/.test(this.kind.key) ? ControlKind.of("input") : this.kind;
		return kind.nth(root, this.n, timeout ? { timeout } : {});
	}

	async isVisibleIn(root) {
		return this.kind.nth(root, this.n, { timeout: 1 }).then(() => true, () => false);
	}
}

export class TextTarget {
	static expression = "{string}";
	static fromArgs([text]) {
		return new TextTarget(text);
	}

	constructor(text) {
		this.text = text;
	}

	toString() {
		return `"${this.text}"`;
	}

	/** Any element a user could mean by a text: a control with that name, a label, or text. */
	candidates(root) {
		const exactly = (role) => root.getByRole(role, { name: this.text, exact: true });
		return [
			...["button", "link", "tab", "menuitem", "option", "checkbox", "radio"].map(exactly),
			root.getByLabel(this.text, { exact: true }),
			root.getByText(this.text, { exact: true }),
			...Finder.partial([root.getByRole("button", { name: this.text }), root.getByText(this.text)])
		];
	}

	async resolve(root, { input = false, ...options } = {}) {
		if (input) {
			return Field.find(root, this.text, options);
		}
		return Finder.first(this.candidates(root), {
			what: String(this), explain: () => Finder.visibleNames(root, [], this.text), ...options
		});
	}

	async isVisibleIn(root) {
		return Finder.anyVisible(this.candidates(root));
	}
}

export class AnyTarget extends PositionTarget {
	static expression = "a/an {word}";
	static fromArgs([word]) {
		return new AnyTarget(1, ControlKind.of(word));
	}

	toString() {
		return `a ${this.kind.word}`;
	}
}

/** The targets every verb takes. */
export const TARGETS = [NamedTarget, PositionTarget, TextTarget];

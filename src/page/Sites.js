// The sites `Given I open the site "<name>"` knows, and the app's language.

export class Sites {
	/**
	 * @param {Record<string, string>} patterns  name -> URL; "*" for any other name. URLs may
	 *   contain {name}, and {0}, {1} ... for `with the parameters: "a", "b"`.
	 * @param {string} [language]  added as sap-language, so the texts steps match are known
	 */
	constructor(patterns = {}, language) {
		this.patterns = patterns;
		this.language = language;
	}

	/** URL of a named site: its entry, else the "*" entry, else the name itself (a URL or path). */
	url(name, parameters = []) {
		const pattern = this.patterns[name] ?? this.patterns["*"] ?? name;
		const withName = pattern.replaceAll("{name}", encodeURIComponent(name));
		const url = parameters.reduce((u, value, i) => u.replaceAll(`{${i}}`, encodeURIComponent(value)), withName);
		return this.#withLanguage(url);
	}

	/** Adds sap-language before the #hash, unless the URL has one. */
	#withLanguage(url) {
		if (!this.language || /[?&]sap-language=/.test(url)) {
			return url;
		}
		const [path, hash = ""] = url.split(/(?=#)/);
		const separator = path.includes("?") ? "&" : "?";
		return `${path}${separator}sap-language=${encodeURIComponent(this.language)}${hash}`;
	}
}

/** Parses `"a", "b"` (the rest of a step) into ["a", "b"]. */
export function parseList(text = "") {
	return [...text.matchAll(/"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1] ?? m[2]);
}

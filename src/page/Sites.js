// The sites `Given I open the site "<name>"` knows, the app's language and UI5's animation mode.

export class Sites {
	/**
	 * @param {Record<string, string>} patterns  name -> URL; "*" for any other name. URLs may
	 *   contain {name}, and {0}, {1} ... for `with the parameters: "a", "b"`.
	 * @param {string} [language]  added as sap-language, so the texts steps match are known
	 * @param {string} [animationMode]  added as sap-ui-animation-mode: "none" for tests (no fading
	 *   dialogs and toasts to wait for), else "minimal", "basic" or "full"
	 * @param {Record<string, string>} [parameters]  more URL parameters for every site (e.g. sap-client)
	 */
	constructor(patterns = {}, language, animationMode, parameters = {}) {
		this.patterns = patterns;
		this.language = language;
		this.animationMode = animationMode;
		this.parameters = parameters;
	}

	/** URL of a named site: its entry, else the "*" entry, else the name itself (a URL or path). */
	url(name, parameters = []) {
		const pattern = this.patterns[name] ?? this.patterns["*"] ?? name;
		const withName = pattern.replaceAll("{name}", encodeURIComponent(name));
		const url = parameters.reduce((u, value, i) => u.replaceAll(`{${i}}`, encodeURIComponent(value)), withName);
		const all = { "sap-language": this.language, "sap-ui-animation-mode": this.animationMode, ...this.parameters };
		return Object.entries(all).reduce((u, [key, value]) => withParameter(u, key, value), url);
	}
}

/** Adds a URL parameter before the #hash, unless it is not set or the URL has it already. */
function withParameter(url, name, value) {
	if (!value || new RegExp(`[?&]${name}=`).test(url.split("#")[0])) {
		return url;
	}
	const [path, hash = ""] = url.split(/(?=#)/);
	const separator = path.includes("?") ? "&" : "?";
	return `${path}${separator}${name}=${encodeURIComponent(value)}${hash}`;
}

/** Parses `"a", "b"` (the rest of a step) into ["a", "b"]. */
export function parseList(text = "") {
	return [...text.matchAll(/"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1] ?? m[2]);
}

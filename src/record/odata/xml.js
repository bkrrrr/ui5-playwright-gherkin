// A small XML reader for EDMX ($metadata): elements, their attributes and children; text is skipped.
// Enough for metadata documents, and it runs in Node and in a browser alike (no DOMParser needed).

/**
 * @typedef {{ name: string, attrs: Record<string, string>, children: XmlElement[] }} XmlElement
 */

const ENTITIES = { lt: "<", gt: ">", amp: "&", quot: "\"", apos: "'" };
const unescape = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => (e[0] === "#"
	? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1)))
	: ENTITIES[e] ?? m));

/** The local name: edmx:Edmx → Edmx */
const local = (name) => name.slice(name.indexOf(":") + 1);

/**
 * @param {string} text
 * @returns {XmlElement}  the root element
 */
export function parseXml(text) {
	const root = { name: "#root", attrs: {}, children: [] };
	const stack = [root];
	const tag = /<(\/?)([\w.:-]+)((?:\s+[\w.:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<![^>]*>/g;
	const attr = /([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
	for (const m of text.matchAll(tag)) {
		if (!m[2]) continue; // comment, declaration, CDATA
		if (m[1]) {
			const name = local(m[2]);
			while (stack.length > 1 && stack.pop().name !== name) { /* unclosed elements end here */ }
			continue;
		}
		const element = { name: local(m[2]), attrs: {}, children: [] };
		for (const a of m[3].matchAll(attr)) element.attrs[local(a[1])] = unescape(a[2] ?? a[3]);
		stack.at(-1).children.push(element);
		if (!m[4]) stack.push(element);
	}
	return root.children[0] ?? root;
}

/** Every descendant element of this name, depth first. */
export function all(element, name, found = []) {
	for (const child of element.children) {
		if (child.name === name) found.push(child);
		all(child, name, found);
	}
	return found;
}

/** The direct children of this name. */
export const childrenOf = (element, name) => element.children.filter((c) => c.name === name);

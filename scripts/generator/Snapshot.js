// Reading what a sample shows: Playwright's aria snapshot as a list of nodes, and which
// names are good for steps.

/**
 * Parses an aria snapshot into nodes { role, name, flags, depth, ancestors }.
 * @param {string} snapshot
 */
export function parseSnapshot(snapshot) {
	const nodes = [];
	const open = [];
	for (const raw of snapshot.split("\n")) {
		// YAML quotes lines that contain ": ", e.g. - 'button "Show (Growing: True)"'
		const line = raw.replace(/^(\s*- )'(.*)'(:?)$/, (_, start, body, colon) => start + body.replace(/''/g, "'") + colon);
		const match = line.match(/^(\s*)- (\w+)(?: "((?:[^"\\]|\\.)*)")?((?: \[[^\]]+\])*)/);
		if (!match) {
			continue;
		}
		const depth = match[1].length / 2;
		while (open.length && open.at(-1).depth >= depth) {
			open.pop();
		}
		const node = {
			role: match[2],
			name: match[3]?.replace(/\\"/g, "\""),
			flags: match[4] || "",
			depth,
			ancestors: open.map((n) => n.role)
		};
		nodes.push(node);
		open.push(node);
	}
	return nodes;
}

/**
 * Names that change with time or layout make flaky steps: dates and times, "Year 2026", "94 more"
 * (tokens that do not fit), and the overflow button of a toolbar.
 */
const CHANGING = /\d{1,2}:\d{2}|\b(january|february|march|april|may|june|july|august|september|october|november|december)\b|^year \d+|\d+ more$|^(additional options|more)$/i;

/** A name a step can use: short, no quotes or ids, has a letter (or is a small number), does not change. */
export function usable(name) {
	return !!name && name.length <= 60 && !/["\n\t\\]|__|\{|\}/.test(name) &&
		(/\p{L}/u.test(name) || /^\d{1,3}$/.test(name)) && !CHANGING.test(name);
}

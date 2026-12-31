// The files Playwright compiled before it loaded them, plain JavaScript, too: what V8 counts is the compiled text.
// While the tests are counted Playwright keeps them in a folder of their own.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const FOLDER = "PLAYWRIGHT_TRANSFORM_CACHE_DIR";

/** The environment in which Playwright compiles into this folder */
export const compilingTo = (folder) => ({ [FOLDER]: folder });

/** The map at the end of a text, if there is one */
export function mapIn(text) {
	const [, encoded] = text.match(/^\/\/# sourceMappingURL=data:application\/json[^,]*;base64,(\S+)\s*$/m) ?? [];
	return encoded ? JSON.parse(Buffer.from(encoded, "base64").toString()) : null;
}

/** @type {Map<string, { text: string, source: string }>} */
const read = new Map();

/** What Playwright made of a file so far: the texts compiled from this one */
export function compiledFrom(source, folder = process.env[FOLDER]) {
	if (!folder || !existsSync(folder)) return [];
	const paths = readdirSync(folder, { recursive: true }).filter((path) => path.endsWith(".js"));
	for (const path of paths.map((name) => join(folder, name)).filter((name) => !read.has(name))) {
		// Playwright's checksum in the first line is not part of what runs
		const text = readFileSync(path, "utf8").replace(/^\/\/ [\da-f]{40}\n/, "");
		read.set(path, { text, source: mapIn(text)?.sourcesContent?.[0] });
	}
	return [...read.values()].filter((file) => file.source === source).map(({ text }) => text);
}

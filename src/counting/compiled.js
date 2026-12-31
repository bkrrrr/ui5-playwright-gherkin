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

const read = new Set();
/** @type {Map<string, string[]>} a file's text → the texts compiled from it */
const compiled = new Map();

/** What Playwright compiled so far: a file's text → the texts it became */
export function compiledTexts(folder = process.env[FOLDER]) {
	if (!folder || !existsSync(folder)) return compiled;
	const paths = readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((path) => path.endsWith(".js") && !read.has(path));
	for (const path of paths) {
		read.add(path);
		// Playwright's checksum in the first line is not part of what runs
		const text = readFileSync(join(folder, path), "utf8").replace(/^\/\/ [\da-f]{40}\n/, "");
		const source = mapIn(text)?.sourcesContent?.[0];
		if (source) compiled.set(source, [...compiled.get(source) ?? [], text]);
	}
	return compiled;
}

// A small repo a test writes: path → text; its folder
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "./test.js";

let repos = 0;
export function repo(files) {
	const dir = test.info().outputPath(`repo-${repos++}`);
	for (const [path, text] of Object.entries(files)) {
		mkdirSync(dirname(join(dir, path)), { recursive: true });
		writeFileSync(join(dir, path), text);
	}
	return dir;
}

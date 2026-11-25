// test/samples.json: all demo kit samples of the pinned UI5 version, and what the generator
// found out about them (skipped, interactions that break a sample, samples that do not load).

import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";

const GITHUB = "https://api.github.com/repos/UI5/openui5";

export class SampleList {
	constructor(file, ui5Version) {
		this.file = file;
		this.ui5Version = ui5Version;
	}

	/** All samples as "<library>/<Sample>"; the list is read from GitHub when the file is missing. */
	async names() {
		if (!existsSync(this.file)) {
			await this.#write({ ui5: this.ui5Version, libraries: await this.#fromGitHub() });
		}
		const { libraries } = await this.#read();
		return Object.entries(libraries).flatMap(([library, names]) => names.map((name) => `${library}/${name}`));
	}

	/**
	 * Records what a run found. A full run replaces the lists; a run on some samples
	 * (partial) replaces only their entries.
	 */
	async record({ processed, partial, skipped, sampleErrors, notLoading }) {
		const list = await this.#read();
		const done = new Set(processed);
		const notDone = ([name]) => !done.has(name);
		const kept = (entries) => (partial ? Object.fromEntries(Object.entries(entries || {}).filter(notDone)) : {});
		const keptNames = (names) => (partial ? (names || []).filter((name) => !done.has(name)) : []);
		list.skipped = [...keptNames(list.skipped), ...skipped].sort();
		// interactions left out because the sample itself throws when used
		list.sampleErrors = sorted({ ...kept(list.sampleErrors), ...sampleErrors });
		// samples that do not load at this UI5 version (broken in the SDK itself), with the first error
		list.notLoading = sorted({ ...kept(list.notLoading), ...notLoading });
		await this.#write(list);
	}

	/** Folders under <library>/test/.../demokit/sample that have a manifest.json on the SDK. */
	async #fromGitHub() {
		const libraries = {};
		const folders = await (await fetch(`${GITHUB}/contents/src?ref=${this.ui5Version}`)).json();
		await Promise.all(folders.filter((e) => e.type === "dir").map(async ({ name: library }) => {
			const path = library.replaceAll(".", "/");
			const entries = await (await fetch(`${GITHUB}/contents/src/${library}/test/${path}/demokit/sample?ref=${this.ui5Version}`)).json();
			if (!Array.isArray(entries)) {
				return;
			}
			const names = [];
			await Promise.all(entries.filter((e) => e.type === "dir").map(async ({ name }) => {
				const manifest = `https://sdk.openui5.org/${this.ui5Version}/test-resources/${path}/demokit/sample/${name}/manifest.json`;
				if ((await fetch(manifest, { method: "HEAD" })).ok) {
					names.push(name); // folders without a manifest are shared data or test pages
				}
			}));
			if (names.length) {
				libraries[library] = names.sort((x, y) => x.toLowerCase().localeCompare(y.toLowerCase()));
			}
		}));
		return sorted(libraries);
	}

	async #read() {
		return JSON.parse(await readFile(this.file, "utf8"));
	}

	async #write(list) {
		await writeFile(this.file, JSON.stringify(list, null, "\t") + "\n");
	}
}

const sorted = (entries) => Object.fromEntries(Object.entries(entries).sort());

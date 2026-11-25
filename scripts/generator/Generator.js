// Generates one feature per sample: open it, take inventory of what it shows, keep what is
// still there in a second load, try each interaction, write the feature. Samples run in
// parallel, one browser context per worker.

import { chromium } from "@playwright/test";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { writeFeature } from "./FeatureWriter.js";
import { Inventory } from "./Inventory.js";
import { parseSnapshot } from "./Snapshot.js";
import { isTestToolSample } from "./TestTools.js";
import { Trial } from "./Trial.js";

export class Generator {
	/**
	 * @param {object} options
	 * @param {import("./SampleHost.js").SampleHost} options.host
	 * @param {string} options.outDir      one folder per library inside
	 * @param {number} options.workers     parallel browser contexts
	 * @param {string} [options.snapshotDir]  keep each sample's aria snapshot there
	 */
	constructor({ host, outDir, workers, snapshotDir }) {
		Object.assign(this, { host, outDir, workers, snapshotDir });
		this.written = [];
		this.skipped = [];
		this.sampleErrors = {};
		this.notLoading = {};
	}

	/** @param {string[]} samples  "<library>/<Sample>" */
	async run(samples) {
		for (const library of new Set(samples.map((name) => name.split("/")[0]))) {
			await mkdir(this.outDir + library, { recursive: true });
		}
		if (this.snapshotDir) {
			await mkdir(this.snapshotDir, { recursive: true });
		}
		const browser = await chromium.launch();
		const queue = [...samples];
		const worker = async () => {
			const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
			while (queue.length) {
				await this.#sample(context, queue.shift());
			}
			await context.close();
		};
		await Promise.all(Array.from({ length: this.workers }, worker));
		await browser.close();
	}

	async #sample(context, name) {
		const file = `${this.outDir}${name}.feature`;
		if (await isTestToolSample(this.host, name)) {
			this.skipped.push(name); // an OPA/QUnit test page: nothing for a user
			await rm(file, { force: true });
			return;
		}
		const page = await context.newPage();
		const loadErrors = collectLoadErrors(page);
		try {
			await this.host.openToRead(page, name);
			const snapshot = await page.locator("body").ariaSnapshot();
			if (this.snapshotDir) {
				await writeFile(`${this.snapshotDir}/${name.replace("/", "__")}.yml`, snapshot);
			}
			const found = await new Inventory(page).take(parseSnapshot(snapshot));
			found.checks = await this.#stillVisible(context, name, found.checks);
			found.interactions = await this.#tryAll(context, name, found.interactions);
			if (!found.checks.length && !found.interactions.length) {
				this.skipped.push(name); // nothing a user can see by name or press: not worth a feature
				await rm(file, { force: true });
			} else {
				await writeFile(file, writeFeature(name, found));
				this.written.push(name);
			}
		} catch (error) {
			this.notLoading[name] = whyNotLoading(error, loadErrors);
			await rm(file, { force: true });
		} finally {
			await page.close();
		}
	}

	/** Re-checks in a second page load: states a sample shows only while loading are left out. */
	async #stillVisible(context, name, checks) {
		const page = await context.newPage();
		try {
			await page.goto(this.host.url(name));
			return await new Inventory(page).stillVisible(checks);
		} finally {
			await page.close();
		}
	}

	/** Each interaction in its own fresh page; keeps those that passed, at most three. */
	async #tryAll(context, name, interactions) {
		const tried = [];
		for (const interaction of interactions) {
			const page = await context.newPage();
			try {
				const result = await new Trial(page, interaction).run(this.host, name);
				if (result.errors.length) {
					// the sample itself throws when used like this: leave it out, note it
					this.sampleErrors[name] = { ...this.sampleErrors[name], [`${interaction.kind} ${interaction.target}`]: result.errors[0] };
				} else if (result.steps.length) {
					tried.push({ ...interaction, steps: result.steps });
				}
			} finally {
				await page.close();
			}
		}
		return tried.slice(0, 3);
	}
}

/** Collects page errors and console errors while a sample loads, to say why it does not. */
function collectLoadErrors(page) {
	const errors = [];
	page.on("pageerror", (error) => errors.push(error.message.split("\n")[0]));
	page.on("console", (message) => {
		if (message.type() === "error" && /failed|error/i.test(message.text())) {
			errors.push(message.text().replace(/^\S+ \S+ /, "").split("\n")[0]); // without UI5's timestamp
		}
	});
	return errors;
}

/** The most telling reason: the missing module, not the usual 404 of Component-preload.js. */
function whyNotLoading(error, loadErrors) {
	if (/UI5 is not busy/.test(error.message)) {
		return "stays busy: its busy indicator never ends";
	}
	const telling = loadErrors.filter((m) => !/preload|status of 404/i.test(m)).find((m) => /ModuleError|failed to load|resolve/i.test(m));
	return telling || loadErrors[0] || error.message.split("\n")[0];
}

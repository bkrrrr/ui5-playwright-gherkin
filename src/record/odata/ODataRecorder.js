// Records the OData data a Playwright page reads (every frame of it): the app manifests tell which
// services there are; their $metadata, annotation files and every exchange go to a DataCollector.
//
//   const data = new ODataRecorder(page);
//   data.start();                     // before the app loads, so its manifest and $metadata are seen
//   ...                               // the user works in the app
//   const { services } = await data.stop();

import { DataCollector } from "./collect.js";

const TEXT = /json|xml|multipart|text/i;

export class ODataRecorder {
	/** @param {import("@playwright/test").Page} page */
	constructor(page) {
		this.page = page;
		this.collector = new DataCollector();
		this.pending = new Set();
		this.listener = (request) => {
			const work = this.#take(request).catch(() => {}).finally(() => this.pending.delete(work));
			this.pending.add(work);
		};
	}

	start() {
		this.page.on("requestfinished", this.listener);
	}

	/** Stops listening; what was read, per service. */
	async stop() {
		this.page.off("requestfinished", this.listener);
		return this.result();
	}

	/** What was read so far (a $metadata the browser had cached is fetched once more). */
	async result() {
		while (this.pending.size) await Promise.all([...this.pending]);
		for (const root of this.collector.missingMetadata()) {
			const response = await this.page.request.get(`${root}$metadata`).catch(() => null);
			if (response?.ok()) this.collector.exchange({ method: "GET", url: `${root}$metadata`, status: 200, response: await response.text() });
		}
		return this.collector.result();
	}

	async #take(request) {
		const url = request.url();
		const type = request.resourceType();
		const manifest = /\/manifest\.json(?:[?#]|$)/.test(url);
		if (!manifest && type !== "xhr" && type !== "fetch") return;
		const response = await request.response();
		if (!response) return;
		const headers = await response.allHeaders();
		const contentType = headers["content-type"] ?? "";
		if (!TEXT.test(contentType) && response.status() !== 204) return;
		const text = response.status() === 204 ? "" : await response.text();
		if (manifest) {
			try {
				this.collector.manifest(url, JSON.parse(text));
			} catch { /* not a manifest after all */ }
			return;
		}
		this.collector.exchange({
			method: request.method(), url, status: response.status(),
			requestType: (await request.allHeaders())["content-type"] ?? null, body: request.postData(),
			responseType: contentType, response: text
		});
	}
}

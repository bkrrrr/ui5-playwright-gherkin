// The sample host (test/host/server.js) as the generator uses it: start it, open a sample.

import { spawn } from "node:child_process";
import { Waiting } from "../../src/page/Waiting.js";

export class SampleHost {
	constructor(rootDir, port) {
		this.rootDir = rootDir;
		this.port = port;
	}

	async start() {
		this.server = spawn(process.execPath, [`${this.rootDir}test/host/server.js`], {
			env: { ...process.env, PORT: String(this.port) }, stdio: "ignore"
		});
		await new Promise((resolve) => setTimeout(resolve, 500));
	}

	stop() {
		this.server?.kill();
	}

	url(name) {
		return `http://localhost:${this.port}/sample.html?id=${name}`;
	}

	/** URL of a sample's folder, e.g. for its manifest.json. */
	folder(name) {
		const [library, id] = name.split("/");
		return `http://localhost:${this.port}/test-resources/${library.replaceAll(".", "/")}/demokit/sample/${id}/`;
	}

	/** Opens a sample and waits until UI5 shows it, as the steps do. */
	async open(page, name) {
		await page.goto(this.url(name));
		await new Waiting(page).untilReady();
	}

	/**
	 * Opens a sample to read it: a second chance when the first load misses the timeout
	 * (under load), then waits for the network to rest so the snapshot is complete.
	 */
	async openToRead(page, name) {
		await page.goto(this.url(name));
		const view = page.locator(".sapUiView").first();
		await view.waitFor({ state: "attached", timeout: 30_000 }).catch(() => page.reload());
		await view.waitFor({ state: "attached", timeout: 30_000 });
		await page.waitForLoadState("networkidle");
		await page.waitForTimeout(500);
	}
}

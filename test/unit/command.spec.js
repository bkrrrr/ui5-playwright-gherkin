// The command `ui5-playwright-gherkin record`, as a person starts it. The test works in the command's browser.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { expect, test } from "./test.js";

const BIN = join(import.meta.dirname, "../../bin/ui5-playwright-gherkin.js");
const METADATA = `<?xml version="1.0"?><edmx:Edmx Version="4.0" xmlns:edmx="http://docs.oasis-open.org/odata/ns/edmx">
<edmx:DataServices><Schema Namespace="shop" xmlns="http://docs.oasis-open.org/odata/ns/edm">
<EntityContainer Name="C"><EntitySet Name="Products" EntityType="shop.Product"/></EntityContainer>
<EntityType Name="Product"><Key><PropertyRef Name="ID"/></Key>
<Property Name="ID" Type="Edm.Int32" Nullable="false"/><Property Name="name" Type="Edm.String"/></EntityType>
</Schema></edmx:DataServices></edmx:Edmx>`;

const freePort = () => new Promise((done) => {
	const server = createServer().listen(0, "127.0.0.1", () => {
		const { port } = server.address();
		server.close(() => done(port));
	});
});

function start(cwd, ...args) {
	const child = spawn(process.execPath, [BIN, ...args], { cwd, env: { ...process.env, UI5_STEPS: "[\"steps.js\"]" } });
	const command = {
		child, out: "",
		ended: new Promise((done) => child.on("close", done)),
		printed: (text) => new Promise((done, fail) => {
			const look = () => { if (command.out.includes(text)) done(); };
			look();
			child.stdout.on("data", look);
			child.on("close", () => fail(new Error(`ended without "${text}": ${command.out}`)));
		})
	};
	for (const stream of [child.stdout, child.stderr]) stream.prependListener("data", (text) => { command.out += text; });
	return command;
}

/** A folder with a Playwright config, and the command recording there */
async function record(baseURL, ...args) {
	const cwd = test.info().outputPath("project"), port = await freePort();
	mkdirSync(cwd, { recursive: true });
	writeFileSync(join(cwd, "steps.js"), "");
	writeFileSync(join(cwd, "playwright.config.js"), `export default { use: ${JSON.stringify({
		baseURL, locale: "en-US", ui5Sites: { Products: "fixtures/products.html" },
		launchOptions: { headless: true, args: [`--remote-debugging-port=${port}`] }
	})} };\n`);
	const command = start(cwd, "record", "Products", ...args);
	await command.printed("Scenario:");
	const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
	const [page] = browser.contexts()[0].pages();
	return { cwd, command, page };
}

test("how it is used, and what it refuses", async () => {
	const cwd = test.info().outputPath();
	const help = start(cwd, "--help"), nothing = start(cwd, "record");
	const lynx = start(cwd, "record", "Products", "--browser", "lynx");
	expect(await Promise.all([help.ended, nothing.ended, lynx.ended])).toEqual([0, 1, 1]);
	expect(help.out).toContain("Usage: ui5-playwright-gherkin record");
	expect(lynx.out).toContain("Unknown browser \"lynx\"");
});

test("what is clicked becomes a scenario in the feature file; closing the window stops", async ({ baseURL }) => {
	const { cwd, command, page } = await record(baseURL, "--out", "products.feature", "--scenario", "A product");
	await page.getByRole("button", { name: "Add" }).click();
	await expect(page.getByRole("dialog")).toBeVisible();
	await page.close();
	expect(await command.ended, command.out).toBe(0);
	expect(command.out).toContain("2 steps written to products.feature");
	expect(readFileSync(join(cwd, "products.feature"), "utf8")).toBe(`Feature: Recorded

  Scenario: A product
    Given I open the site "Products"
    When I press the button "Add"
`);
});

test("the data the app reads goes into the mock server's files; Ctrl+C stops", async ({ baseURL }) => {
	const cors = { "access-control-allow-origin": "*" };
	const service = createServer((req, res) => (req.url.endsWith("$metadata")
		? res.writeHead(200, { ...cors, "content-type": "application/xml" }).end(METADATA)
		: res.writeHead(200, { ...cors, "content-type": "application/json;odata.metadata=minimal" })
			.end(JSON.stringify({ "@odata.context": "$metadata#Products", value: [{ ID: 1, name: "Tablet" }] }))));
	await new Promise((done) => service.listen(0, "127.0.0.1", done));
	const { cwd, command, page } = await record(baseURL, "--data", "webapp", "--out", "products.feature");
	writeFileSync(join(cwd, "products.feature"), "Feature: Mine\n");
	await page.getByRole("button", { name: "Add" }).waitFor();
	await page.evaluate(async (url) => {
		for (const path of ["$metadata", "Products"]) await (await fetch(url + path)).text();
	}, `http://127.0.0.1:${service.address().port}/shop/`);
	command.child.kill("SIGINT"); // the page stays open until all it read is recorded
	expect(await command.ended, command.out).toBe(0);
	service.closeAllConnections();
	service.close();
	expect(command.out).toContain("Products 1 new, 0 updated");
	expect(readFileSync(join(cwd, "products.feature"), "utf8")).toMatch(/^Feature: Mine\n\n {2}Scenario: Recorded\n/);
});

test("closing the window while the app still loads stops, too", async ({ baseURL }) => {
	const { command, page } = await record(baseURL);
	await page.close();
	expect(await command.ended, command.out).toBe(0);
	expect(command.out).toContain("I open the site \"Products\"");
});

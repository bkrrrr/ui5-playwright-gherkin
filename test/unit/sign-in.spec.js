// A system that shows its sign-in page instead of the app, as S/4HANA does (test/host/server.js: system/).
import { expect } from "@playwright/test";
import { test } from "../../src/fixtures.js";
import { Ui5Page } from "../../src/page/Ui5Page.js";
import { Recorder } from "../../src/record/index.js";

const SITE = "/system/whoami.html";
const tester = { username: "tester", password: "secret" };

test.describe("with the config's httpCredentials", () => {
	test.use({ httpCredentials: tester, ui5Sites: { "Me": `${SITE}#/me`, "Who am I": SITE } });

	test("opening a site signs in at the sign-in page and shows the app asked for", async ({ page, ui5 }) => {
		await ui5.open("Me");
		await expect(page.getByText("Signed in as tester")).toBeVisible();
		expect(page.url()).toContain(`${SITE}?sap-language=EN`);
		expect(new URL(page.url()).hash).toBe("#/me");
		await ui5.open("Who am I"); // signed in already: no sign-in page
		await expect(page.getByText("Signed in as tester")).toBeVisible();
	});
});

test("of a list of credentials, the app's own", async ({ page, baseURL }) => {
	const other = { username: "other", password: "wrong", origin: "https://other.example.com" };
	const ui5 = new Ui5Page(page, { baseURL, signIn: [other, { ...tester, origin: new URL(baseURL).origin }] });
	await ui5.open(SITE);
	await expect(page.getByText("Signed in as tester")).toBeVisible();
});

test("a refused user fails with its name", async ({ page }) => {
	const ui5 = new Ui5Page(page, { signIn: { username: "tester", password: "wrong" } });
	await expect(ui5.open(SITE)).rejects.toThrow("the sign-in page did not accept the user \"tester\"");
});

test("the recorder signs in, and records none of it", async ({ page }) => {
	const recorder = new Recorder(page, { ui5: new Ui5Page(page, { signIn: tester }) });
	await recorder.start(SITE);
	await expect(page.getByText("Signed in as tester")).toBeVisible();
	expect(await recorder.stop()).toEqual([`Given I open the site "${SITE}"`]);
});

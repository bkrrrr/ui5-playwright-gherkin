// Ui5Page: what it says when a step asks for something unknown, and what a scenario seldom does
/* global window, document */
import { once } from "node:events";
import { createServer } from "node:http";
import { expect, test } from "./test.js";
import { Ui5Page } from "../../src/page/Ui5Page.js";
import { runStep } from "../../scripts/step-runner.js";

test("a value that was not remembered: says what was, and how to remember it", async ({ page }) => {
	const ui5 = new Ui5Page(page);
	expect(() => ui5.recall("Order $order")).toThrow(/\$order: nothing remembered as "order" \(remembered: nothing yet\)/);
	ui5.remember("$customer", "ACME");
	expect(ui5.recall("for $customer")).toBe("for ACME");
	expect(() => ui5.recall("$order")).toThrow(/remembered: \$customer\).*as "order"/);
});

test("an unknown role or device: says which there are", async ({ page }) => {
	await expect(new Ui5Page(page).logInAs("buyer")).rejects.toThrow('no test user for "buyer": set ui5Users in the config');
	const ui5 = new Ui5Page(page, {
		users: { clerk: { username: "c", password: "p" }, manager: { username: "m", password: "p" } },
		deviceSizes: { phone: { width: 400, height: 800 } }
	});
	await expect(ui5.logInAs("buyer")).rejects.toThrow('no test user for "buyer": the roles are clerk, manager');
	await expect(ui5.useDevice("watch")).rejects.toThrow('unknown device "watch", known: phone');
	await ui5.useDevice("Phone");
	expect(page.viewportSize()).toEqual({ width: 400, height: 800 });
});

test("logged in as another role: only that one's login is sent", async ({ page }) => {
	const logins = [];
	const server = createServer((request, response) => {
		if (request.url === "/") logins.push(atob(request.headers.authorization.replace("Basic ", "")));
		response.setHeader("Content-Type", "text/html").end("<p>Hello</p>");
	});
	await once(server.listen(0, "127.0.0.1"), "listening");
	try {
		const baseURL = `http://127.0.0.1:${server.address().port}/`;
		const ui5 = new Ui5Page(page, { baseURL, users: {
			clerk: { username: "clerk", password: "one" }, manager: { username: "manager", password: "two" }
		} });
		for (const role of ["clerk", "manager"]) {
			await ui5.logInAs(role);
			await page.goto(baseURL);
		}
		expect(logins).toEqual(["clerk:one", "manager:two"]);
	} finally {
		server.closeAllConnections();
		server.close();
	}
});

test("opening the site shown with another #hash starts it afresh", async ({ page }) => {
	const ui5 = new Ui5Page(page, { sites: { Start: "fixtures/products.html#a", Other: "fixtures/products.html#b" } });
	await ui5.open("Start");
	await page.evaluate(() => { window.before = true; });
	await ui5.open("Other");
	expect(page.url()).toContain("#b");
	expect(await page.evaluate(() => "before" in window)).toBe(false);
});

test("findText and findField, also at an area or in a row", async ({ page }) => {
	const ui5 = new Ui5Page(page);
	await page.setContent(`<label for="email">Email</label><input id="email">
		<table><tbody><tr><td>Notebook</td><td><span>Sold out</span></td></tr><tr><td>Monitor</td><td><span>Sold out</span></td></tr></tbody></table>`);
	await expect(await ui5.findField("Email", { editable: true })).toHaveAttribute("id", "email");
	await expect(await ui5.findText("Notebook")).toBeVisible();
	const inRow = await ui5.findText("Sold out", { inRow: "Monitor", strict: true });
	expect(await inRow.evaluate((el) => el.closest("tr").rowIndex)).toBe(1);
});

test("a key goes to the field written last when nothing has the focus", async ({ page }) => {
	const ui5 = new Ui5Page(page);
	await page.setContent(`<input aria-label="Search" onkeydown="if (event.key === 'Enter') document.title = this.value">`);
	await ui5.write(await ui5.findField("Search"), "Monitor");
	await page.evaluate(() => /** @type {HTMLElement} */ (document.activeElement).blur());
	await ui5.pressKey("Enter");
	await expect(page).toHaveTitle("Monitor");
});

test("a value help that opens on F4 only: select opens it", async ({ page }) => {
	const ui5 = new Ui5Page(page);
	await page.setContent(`<input id="box" aria-label="Category">
		<div id="list" class="sapMPopover" style="display:none"><div role="option">Laptops</div><div role="option">Screens</div></div>`);
	await page.evaluate(() => {
		const field = /** @type {HTMLInputElement} */ (document.getElementById("box")), list = document.getElementById("list");
		field.addEventListener("keydown", (e) => { if (e.key === "F4") list.style.display = "block"; });
		list.addEventListener("click", (e) => {
			field.value = /** @type {HTMLElement} */ (e.target).innerText;
			list.style.display = "none";
		});
	});
	await ui5.select(await ui5.findField("Category"), "Screens");
	await expect(page.locator("#box")).toHaveValue("Screens");
});

test("an empty field has nothing to remember", async ({ page }) => {
	await page.setContent('<input aria-label="Order">');
	await expect(runStep(new Ui5Page(page), 'I remember the value of "Order" as "order"'))
		.rejects.toThrow('"Order" is empty: nothing to remember as "order"');
});

test("the toolbar overflow step does nothing without one", async ({ page }) => {
	await page.setContent("<button>Add</button>");
	await runStep(new Ui5Page(page), "I open the toolbar overflow if present");
	await expect(page.getByRole("button")).toHaveCount(1);
});

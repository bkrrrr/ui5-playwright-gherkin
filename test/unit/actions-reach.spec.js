// An action reaches what it is meant for, also when the page moves or takes the focus in the same moment.
import { expect, test } from "@playwright/test";
import { Ui5Page } from "../../src/page/Ui5Page.js";

/** A page that collapses its header once scrolled, as sap.f.DynamicPage does: its rows then move up. */
const LIST = `<style>
		body { margin: 0; height: 100vh; overflow: auto; overflow-anchor: none }
		header { height: 240px; transition: height 400ms linear } .scrolled header { height: 20px }
		[role=row] { height: 30px }
	</style>
	<header></header><div role="table"></div><output></output>
	<script>
		const row = (i) => '<div role="row" data-i="' + i + '">Entity ' + i + '.</div>';
		document.querySelector("[role=table]").innerHTML = Array.from({ length: 60 }, (_, i) => row(i + 1)).join("");
		document.addEventListener("scroll", () => document.body.classList.add("scrolled"), true);
		// a button pressed before that may be released over another row: the browser then drops the click
		document.addEventListener("mousedown", (e) => {
			const moved = document.querySelector("header").offsetHeight === 20;
			document.title = moved ? "Pressed " + e.target.dataset.i : "Pressed before the page had moved";
		});
	</script>`;

for (const entity of [35, 45]) {
	test(`a press in a row scrolled into view waits until the page has moved for it (${entity})`, async ({ page }) => {
		const ui5 = new Ui5Page(page);
		await page.setContent(LIST);
		await ui5.press(page.getByRole("row").filter({ hasText: `Entity ${entity}.` }));
		await expect(page).toHaveTitle(`Pressed ${entity}`, { timeout: 1_000 });
	});
}

test("select opens the list of its own box when the page moves the focus elsewhere", async ({ page }) => {
	const ui5 = new Ui5Page(page);
	await page.goto("fixtures/focus-taken.html");
	await ui5.waiting.untilReady();
	const box = page.getByRole("combobox", { name: "Status" });
	await ui5.select(box, "Accepted");
	await expect(box).toHaveValue("Accepted");
});

test("select does not close a list that is open and still waits for its values", async ({ page }) => {
	const ui5 = new Ui5Page(page);
	await page.setContent(`<input role="combobox" aria-label="Status" aria-expanded="false">
		<div class="sapMPopover" id="list" hidden style="width:200px;height:100px">Loading</div>
		<script>
			const box = document.querySelector("input"), list = document.querySelector("#list");
			const open = (yes) => { list.hidden = !yes; box.setAttribute("aria-expanded", yes); };
			box.addEventListener("click", () => {
				open(true);
				setTimeout(() => {
					list.innerHTML = '<div role="option">Accepted</div>';
					list.firstChild.addEventListener("click", () => { box.value = "Accepted"; open(false); });
				}, 600);
			});
			box.addEventListener("keydown", (e) => { if (e.key === "F4") open(list.hidden); });
		</script>`);
	const box = page.getByRole("combobox", { name: "Status" });
	await ui5.select(box, "Accepted");
	await expect(box).toHaveValue("Accepted");
});

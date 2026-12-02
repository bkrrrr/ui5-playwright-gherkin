import { expect, test } from "@playwright/test";
import { Ui5Page } from "../../src/page/Ui5Page.js";

test("opens the toolbar overflow only when its trigger is visible", async ({ page }) => {
	const ui5 = new Ui5Page(page);

	await page.setContent('<button>Add randomized product</button>');
	await ui5.openToolbarOverflowIfPresent();
	await expect(page.getByRole("button", { name: "Add randomized product" })).toBeVisible();

	await page.setContent(
		'<button aria-label="Additional Options" onclick="document.querySelector(\'#menu\').hidden = false">More</button>' +
		'<div id="menu" hidden><button>Add randomized product</button></div>'
	);
	await ui5.openToolbarOverflowIfPresent();
	await expect(page.getByRole("button", { name: "Add randomized product" })).toBeVisible();
});

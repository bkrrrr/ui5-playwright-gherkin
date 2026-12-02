import { expect, test } from "@playwright/test";
import { writeFeature } from "../../scripts/generator/FeatureWriter.js";

test("opens TableMultiSelectMode's overflow before checking its hidden action", () => {
	const feature = writeFeature("sap.m/TableMultiSelectMode", {
		checks: [
			'I should see the title "Products"',
			'I should see the button "Add randomized product"',
			'I should see the checkbox "Select All"'
		],
		interactions: []
	});

	expect(feature.indexOf("When I open the toolbar overflow if present"))
		.toBeLessThan(feature.indexOf('Then I should see the button "Add randomized product"'));
	expect(feature.indexOf('When I press "Escape" key'))
		.toBeLessThan(feature.indexOf('Then I should see the checkbox "Select All"'));
});

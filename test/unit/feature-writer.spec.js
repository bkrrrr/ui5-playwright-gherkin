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

test("gives a sample that is slow on purpose its own step time limit, and says why", () => {
	const slow = writeFeature("sap.ui.table/OData2", { checks: ['I should see the title "Products"'], interactions: [] });
	expect(slow).toContain("# its mock backend answers every request after 2 s");
	expect(slow).toMatch(/^@smoke @ui5StepTimeLimit:10000\nFeature: Sample sap.ui.table\/OData2$/m);

	const other = writeFeature("sap.m/Button", { checks: ['I should see the button "Accept"'], interactions: [] });
	expect(other).not.toContain("ui5StepTimeLimit");
});

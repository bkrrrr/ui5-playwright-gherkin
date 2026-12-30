Feature: Locations
	Any step can end with: at the "<area>", in the <n>. row, in the row "<text>".

	Scenario: Areas of a page
		Given I open the site "Button"
		Then I should see the title "Title" at the "page title"
		And I should see the button "Edit Button Label" at the "page header"
		And I should see the button "Emphasized" at the "page footer"
		And I should not see the button "Accept" at the "page footer"

	Scenario: Look at one area for several steps
		Given I open the site "Button"
		When I look at the "page footer"
		Then I should see the button "Emphasized"
		And I should not see the button "Accept"
		When I look at the whole page
		Then I should see the button "Accept"

	Scenario: Regions named by their title
		Given I open the site "SemanticPage"
		Then I should see the button "Add" at the "Footer label"
		And I expect that the button "Previous Page" at the "Details" is "disabled"
		And I expect that the button "Next Page" at the "Details" is "enabled"

	Scenario: Dynamic page header and table toolbar
		Given I open the site "sap.f/DynamicPageFreeStyle"
		Then I should see the button "Edit" at the "page header"
		And I should see the row "HT-2001" at the "page content"
		And I should see the title "Products" at the "toolbar"
		When I press the button "Toggle Footer"
		Then I should see the button "Accept" at the "page footer"

	Scenario: In a row
		Given I open the site "ListSelection"
		When I press the checkbox "Item Selection" in the 2. row
		Then I expect that the 2. row is "selected"
		When I press the checkbox "Item Selection" in the row "HT-1003"
		Then I expect that the 4. row is "selected"
		And I expect that the 1. row is "not selected"

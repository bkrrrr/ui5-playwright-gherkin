Feature: Page areas
	Steps can be narrowed to a part of the page: page header, page footer, page content,
	toolbar, table toolbar, dialog, popover ... or any region named by its title.

	Scenario: Controls in header, content and footer
		Given I open the site "Button"
		Then I should see the page title "Title"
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

	Scenario: Areas named by their title
		Given I open the site "SemanticPage"
		Then I should see the button "Add" at the "Footer label"
		And I expect that the button "Previous Page" at the "Details" is "disabled"
		And I expect that the button "Next Page" at the "Details" is "enabled"

	Scenario: Toolbar of a table
		Given I open the site "TableViewSettingsDialog"
		Then I should see the button "Sort" at the "table toolbar"
		And I should see the title "Products" at the "toolbar"

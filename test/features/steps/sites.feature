Feature: Opening sites

	Scenario: A configured site with parameters
		Given I open the site "Sample" with the parameters: "Button"
		Then I should see the button "Accept"
		And the URL should contain "id=Button"

	Scenario: Phone sized screen
		Given I open the site "Table"
		And I use a "phone"
		Then I should see the title "Products"
		And no errors occurred

	Scenario: A popover
		Given I open the site "ResponsivePopover"
		When I press the button "Popover with Custom Footer"
		Then I should see the text "Notebook" at the "popover"

	Scenario: Message popover
		Given I open the site "MessagePopover"
		When I press the button "2" at the "page footer"
		Then I should see the text "Error" at the "popover"
		When I press the 1. item at the "message popover"
		Then no errors occurred

	Scenario: Back to the page before
		Given I open the site "Products with a sub-page"
		When I press the link "Dialog version"
		Then the URL should contain "fixtures/products.html"
		When I go back
		Then the URL should contain "products-nav.html"
		And I should see the button "Add"
		And no errors occurred

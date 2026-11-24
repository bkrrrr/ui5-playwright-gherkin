Feature: Opening sites

	Scenario: Open a configured site with parameters
		Given I open the site "Sample" with the parameters: "Button"
		Then I should see the button "Accept"
		And the URL should contain "id=Button"

	Scenario: Use a phone sized screen
		Given I open the site "Table"
		And I use a "phone"
		Then I should see the title "Products"
		And no errors occurred

	Scenario: A popover with content
		Given I open the site "ResponsivePopover"
		When I press the button "Popover with Custom Footer"
		Then a popover with the content "Notebook" is open

	Scenario: Message popover items
		Given I open the site "MessagePopover"
		When I press the button "2" at the "page footer"
		Then a popover with the content "Error" is open
		When I press the 1. item at the "message popover"
		Then no errors occurred

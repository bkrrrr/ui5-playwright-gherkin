@journey @mode:serial
Feature: A journey: scenarios that go on where the one before ended

	Scenario: Fill in a value and remember it
		Given I open the site "InputAssisted"
		When I write "Notebook" into "No typeahead"
		And I remember the value of "No typeahead" as "product"
		Then the value of "No typeahead" is "Notebook"

	Scenario: The page is still there
		Given I navigate to the site "InputAssisted"
		Then the value of "No typeahead" is "Notebook"

	Scenario: The remembered value is still there
		Given I navigate to the site "InputAssisted"
		When I write "$product Basic 15" into "No typeahead"
		Then the value of "No typeahead" is "Notebook Basic 15"

	Scenario: Navigating to another site loads it
		Given I navigate to the site "Products with a sub-page"
		When I press the button "Add"
		Then the URL should contain "products-nav.html"
		And I should see the title "New product"

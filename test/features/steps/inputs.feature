Feature: Writing and selecting

	Scenario: Write into an input found by its label
		Given I open the site "InputAssisted"
		When I write "Notebook" into "No typeahead"
		Then the value of "No typeahead" is "Notebook"

	Scenario: Write into the focused input and pick a suggestion
		Given I open the site "InputAssisted"
		When I press the textbox "Product"
		And I write "Note"
		And I press the option "Notebook Basic 15"
		Then the value of "Product" is "Notebook Basic 15"

	Scenario: Write by position
		Given I open the site "InputAssisted"
		When I write "Notebook" into the 2. input
		Then the value of the 2. input is "Notebook"

	Scenario: Select in a combo box
		Given I open the site "ListItemTypes"
		When I select "Navigation" in "List Item type:"
		Then the value of "List Item type:" is "Navigation"

	Scenario: Search
		Given I open the site "TableMultiSelectMode"
		When I press the searchbox "Search products..."
		And I write "Notebook Basic"
		And I press "Enter" key
		Then I should see 4 rows

	Scenario: An open suggestion list does not change where steps look
		Given I open the site "SearchFieldSuggestions"
		When I press the searchbox "Search for..."
		And I write "a"
		Then I should see an option
		And the value of "Search for..." is "a"
		And I should see the text "Suggestions Search:"

	Scenario: Select in a dialog: the dialog stays, the list closes
		Given I open the site "Products"
		When I press the button "Add"
		And I write "Tablet" into "Name" at the "dialog"
		And I select "Tablets" in "Category" at the "dialog"
		Then the value of "Category" at the "dialog" is "Tablets"
		When I press "Save" at the "dialog"
		Then I should see rows
			| Name   | Category | $highlight  |
			| Tablet | Tablets  | Information |

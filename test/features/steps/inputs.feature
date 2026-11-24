Feature: Writing and selecting

	Scenario: Write into an input found by its label
		Given I open the site "InputAssisted"
		When I write into "No typeahead": "Notebook"
		Then the value of "No typeahead" is "Notebook"

	Scenario: Type into the focused input and pick a suggestion
		Given I open the site "InputAssisted"
		When I press the textbox "Product"
		And I type "Note"
		And I press the option "Notebook Basic 15"
		Then the value of "Product" is "Notebook Basic 15"

	Scenario: Value states
		Given I open the site "MultiInputValueStates"
		Then the value-state of "MultiInput with value state 'Error'" is "Error"
		And the value-state of "MultiInput with value state 'Warning'" is "Warning"
		And the value-state of "MultiInput with value state 'Success'" is "Success"

	Scenario: Select in a combo box
		Given I open the site "ListItemTypes"
		When I select "Navigation" in "List Item type:"
		Then the value of "List Item type:" is "Navigation"

	Scenario: Search a table
		Given I open the site "TableMultiSelectMode"
		When I search "Notebook Basic"
		Then I see a table with 4 rows

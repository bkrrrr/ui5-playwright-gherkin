Feature: Tables and lists

	Background:
		Given I open the site "TableViewSettingsDialog"

	Scenario: Rows and cells
		Then some table rows should be
			| $row | Product           | Supplier          | Price    |
			| 1    | Notebook Basic 15 | Very Best Screens | 956.00   |
			| 2    | Notebook Basic 17 | Very Best Screens | 1,249.00 |
		And the 1. row contains "HT-1000"
		And I should see a row containing "HT-1001"

	Scenario: Sort with the view settings dialog
		When I press the button "Sort" at the "table toolbar"
		And I sort by "Price" in "Descending" order
		And I press the button "OK" at the "dialog"
		Then no dialog is open
		And the 1. row contains "Server Power Pro"

	Scenario: Lists count their items
		Given I open the site "ListItemTypes"
		Then I see a list with 100 items
		And the 2. row contains "Notebook Basic 17"

	Scenario: Select rows
		Given I open the site "ListSelection"
		When I press the checkbox "Item Selection" in the 2. row
		Then I expect that the 2. row is "selected"
		And I expect that the 1. row is "not selected"

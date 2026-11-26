Feature: Tables and lists

	Background:
		Given I open the site "TableViewSettingsDialog"

	Scenario: Rows and cells
		Then I should see the rows
			| $row | Product           | Supplier          | Price    |
			| 1    | Notebook Basic 15 | Very Best Screens | 956.00   |
			| 2    | Notebook Basic 17 | Very Best Screens | 1,249.00 |
		And I should see rows
			| Product           | Price  | Supplier          |
			| Notebook Basic 17 | 1,249  | Very Best Screens |
			| Notebook Basic 15 | 956.00 |                   |
		And I should see the text "HT-1000" in the 1. row
		And I should see the row "HT-1001"

	Scenario: Sort with the view settings dialog
		When I press the button "Sort" at the "table toolbar"
		And I press "Descending" at the "dialog"
		And I press "Price" at the "dialog"
		And I press the button "OK" at the "dialog"
		Then I should not see a dialog
		And I should see the text "Server Power Pro" in the 1. row

	Scenario: Count
		Given I open the site "ListItemTypes"
		Then I should see 100 items
		And I should see the text "Notebook Basic 17" in the 2. row

	Scenario: Grid table of sap.ui.table
		Given I open the site "sap.ui.table/Basic"
		Then I should see the row "Notebook Basic 15"
		When I press the 2. row
		Then no errors occurred

	Scenario: Columns per screen size
		Given I open the site "Table"
		Then I should see the columns
			| Desktop | Product | Supplier | Dimensions | Weight | Price |
			| Tablet  | Product | Supplier | Dimensions | Weight | Price |
			| Phone   | Product | Price    |            |        |       |
		And I should see the columns
			| Product | Supplier | Dimensions | Weight | Price |

	Scenario: Rows with highlights and checkboxes: cells by their own column
		Given I open the site "Products"
		Then I should see rows
			| Name    | Category | Status   | $highlight |
			| Monitor | Screens  | Sold out | Error      |
			| Notebook | Laptops | In stock | Success    |

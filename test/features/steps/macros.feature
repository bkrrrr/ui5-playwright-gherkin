Feature: Macro steps

	A repo's own sentences, made of core steps (test/macros/macros.feature).

	Scenario: A macro does its steps with the values given
		Given I open the site "Products"
		When I add the product "Tablet" in the category "Tablets"
		Then I should see rows
			| Name   | Category |
			| Tablet | Tablets  |

	Scenario: A macro takes remembered values too
		Given I open the site "Products"
		When I remember the value of the 1. text in the 2. row as "first"
		And I add the product "Copy of $first" in the category "Screens"
		Then I should see the text "Copy of Monitor"

@animated
Feature: No step waits for what a user would not wait for
	Every step of these tests runs under the step time limit (ui5StepTimeLimit in playwright.config.js).
	These scenarios run twice: without animations, as recommended, and with UI5's animations on (project
	"animated"). Each of them once made a step wait seconds for nothing.

	Scenario: A Select's text lies over its combobox: the click goes to the Select at once
		Given I open the site "Products"
		When I press the button "Add"
		And I select "Tablets" in "Category" at the "dialog"
		Then the value of "Category" at the "dialog" is "Tablets"

	Scenario: On a phone the Select's list is a dialog of its own
		Given I use a "phone"
		And I open the site "Products"
		When I press the button "Add"
		And I select "Screens" in "Category" at the "dialog"
		Then the value of "Category" at the "dialog" is "Screens"

	Scenario: A toast fading in does not hold up the next step
		Given I open the site "Products"
		When I press the button "Add"
		And I write "Tablet" into "Name" at the "dialog"
		And I press "Save" at the "dialog"
		Then I should see the text "Product saved" at the "message toast"
		When I press the button "Add"
		Then I should see a dialog

	Scenario: A field that matches only in part waits while the page is still drawn
		Given I open the site "Drawn late"
		When I write "Rome" into the input "Travel"
		Then the value of the input "Travel" is "Rome"
		And the value of the input "Travel Status" is ""

	Scenario: On a page that is drawn, a field that matches only in part is taken at once
		Given I open the site "Drawn late"
		And I should see the input "Travel"
		When I write "Rome" into the input "Agen"
		Then the value of the input "Agency" is "Rome"

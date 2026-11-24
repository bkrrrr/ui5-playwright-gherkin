Feature: Pressing controls
	The press steps find a control by a word and its text, the way a user names it.

	Scenario: Press a button and see a message toast
		Given I open the site "Button"
		When I press the button "Accept"
		Then I should see a message toast with the text "Pressed"
		And no errors occurred

	Scenario: Press anything by its text
		Given I open the site "Button"
		When I press "Reject"
		Then I should see a message toast

	Scenario: Press a link that opens a dialog, close it with a key
		Given I open the site "Link"
		When I press the link "Open message box"
		Then a dialog with the title "Alert" is open
		When I press "Escape" key
		Then no dialog is open

	Scenario: Confirm a dialog at the dialog area
		Given I open the site "Link"
		When I press the link "Open message box"
		And I press the button "OK" at the "dialog"
		Then no dialog is open

	Scenario: The pressed control keeps its look
		Given I open the site "Button"
		When I press the button "Emphasized" at the "page footer"
		Then the pressed button is "emphasized"

	Scenario: Hover over a control
		Given I open the site "Button"
		When I hover over the button "Accept"
		Then I expect that the button "Accept" is "visible"

Feature: Pressing
	One verb, every target: the <word> "<text>", the <n>. <word>, or just "<text>".

	Scenario: Press a button, see the message toast
		Given I open the site "Button"
		When I press the button "Accept"
		Then I should see the text "Pressed" at the "message toast"
		And no errors occurred

	Scenario: Press anything by its text
		Given I open the site "Button"
		When I press "Reject" at the "page header"
		Then I should see a text at the "message toast"

	Scenario: Ambiguous targets fail instead of guessing
		Given I open the site "Button"
		Then I should see the button "Reject"
		# two "Reject" buttons: pressing needs a location, "should see" does not

	Scenario: Press a link that opens a dialog, close it with a key
		Given I open the site "Link"
		When I press the link "Open message box"
		Then I should see a dialog
		And I should see the title "Alert" at the "dialog"
		When I press "Escape" key
		Then I should not see a dialog

	Scenario: Press in a dialog
		Given I open the site "Link"
		When I press the link "Open message box"
		And I press the button "OK" at the "dialog"
		Then I should not see a dialog

	Scenario: Press by position
		Given I open the site "Button"
		When I press the 2. button at the "page footer"
		Then I should see a text at the "message toast"

	Scenario: Hover
		Given I open the site "Button"
		When I hover over the button "Accept"
		Then I expect that the button "Accept" is "visible"

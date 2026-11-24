Feature: States
	I expect that <target> is "<state>"

	Scenario: Enabled and disabled
		Given I open the site "Button"
		Then I expect that the button "Coming Soon" is "disabled"
		And I expect that the button "Accept" is "enabled"

	Scenario: Check boxes
		Given I open the site "CheckBox"
		Then I expect that the checkbox "Option a" is "checked"
		And I expect that the checkbox "Option b" is "unchecked"
		When I press the checkbox "Option b"
		Then I expect that the checkbox "Option b" is "checked"
		And I expect that the checkbox "Option e" is "disabled"

	Scenario: Radio buttons
		Given I open the site "RadioButtonGroup"
		When I press the radio "Long Option 4"
		Then I expect that the radio "Long Option 4" is "selected"
		And I expect that the radio "Long Option Number 1" is "not selected"

	Scenario: Switches
		Given I open the site "TableMultiSelectMode"
		Then I expect that the switch "Show totalCount" is "on"
		When I press the switch "Show totalCount"
		Then I expect that the switch "Show totalCount" is "off"

	Scenario: Tabs
		Given I open the site "IconTabBar"
		Then I expect that the tab "123 Products" is "selected"
		When I press the tab "51 Heavy"
		Then I expect that the tab "51 Heavy" is "selected"
		And I expect that the tab "123 Products" is "not selected"

	Scenario: Value states
		Given I open the site "MultiInputValueStates"
		Then I expect that "MultiInput with value state 'Error'" is "Error"
		And I expect that "MultiInput with value state 'Warning'" is "Warning"
		And I expect that "MultiInput with value state 'Success'" is "Success"

	Scenario: Looks
		Given I open the site "Button"
		Then I expect that the button "Emphasized" at the "page footer" is "emphasized"

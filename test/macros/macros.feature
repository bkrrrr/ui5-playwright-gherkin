Feature: Sentences of the test suite

	Scenario: I add the product "<name>" in the category "<category>"
		When I press the button "Add"
		And I write "<name>" into "Name" at the "dialog"
		And I select "<category>" in "Category" at the "dialog"
		And I press "Save" at the "dialog"

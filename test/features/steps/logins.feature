Feature: Logged in as a role

	Test systems log in with a test user per role (ui5Users); the steps send that user's login, or sign in as that
	user where the system shows a sign-in page (S/4HANA).

	Scenario: Without a login step the app sees no login
		Given I open the site "Who am I"
		Then I should see the text "Signed in as nobody"

	Scenario: Logged in as a role, the app sees that role's test user
		Given I am logged in as "tester"
		And I open the site "Who am I"
		Then I should see the text "Signed in as tester"

	Scenario: The role's test user signs in at the system's sign-in page
		Given I am logged in as "tester"
		And I open the site "Who am I, behind a sign-in page"
		Then I should see the text "Signed in as tester"

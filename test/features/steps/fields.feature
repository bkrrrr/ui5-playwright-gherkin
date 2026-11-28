Feature: Fields as a user reads them

	Forms of Fiori elements: an amount and its currency under one label, and display forms whose
	values are a description list.

	Scenario: An amount with its currency is one field: writing goes into the amount
		Given I open the site "Prices"
		When I write "100" into "Booking Fee"
		Then the value of "Booking Fee" is "100"

	Scenario: A display value next to its term, read as a user reads it
		Given I open the site "Prices"
		Then the value of "Total Price" is "90.00 EUR"

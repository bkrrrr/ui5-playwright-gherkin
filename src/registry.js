// Given / When / Then of playwright-bdd for this package's test, for the package's own steps
// (steps/playwright.js) and its users' steps.

import { createBdd } from "playwright-bdd";
import { test } from "./fixtures.js";

export const { Given, When, Then, Before, After } = createBdd(test);

// This package's steps, registered with playwright-bdd. defineUi5BddConfig adds this file to
// playwright-bdd's `steps` (it is `ui5Steps`).

import { Given, Then, When } from "../registry.js";
import { defineSteps } from "./index.js";

defineSteps({ Given, When, Then });

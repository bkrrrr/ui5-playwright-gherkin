// Which of this package's code the features run (npm run coverage)
import { After, Before } from "../../src/index.js";
import { saveCounts, startCounting } from "../../src/counting.js";

Before(({ page }) => startCounting(page));
After(({ page }) => saveCounts(page));

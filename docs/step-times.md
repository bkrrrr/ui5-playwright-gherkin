# Step times

Runs of the repository's tests with `UI5_STEP_TIMES=1`, newest last (`node scripts/step-times.js "<label>"`). Runs on the oven, a busy machine: compare runs, not absolute numbers.

## Comparison

| run | own mean | own median | own p90 | own total | raw total | over 300 ms | over 500 ms | over 1000 ms | over 1500 ms | features over 1500 ms | duration |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| before | 178 | 57 | 487 | 1146 s | 4636 s | 1095 | 621 | 214 | 87 | 38 | |
| after 1 | 148 | 51 | 376 | 952 s | 4910 s | 827 | 459 | 142 | 59 | 31 | |
| after 2 | 141 | 46 | 378 | 902 s | 4356 s | 843 | 451 | 130 | 49 | 27 | 43.9 min |
| after 3 | 92 | 41 | 231 | 586 s | 3151 s | 437 | 205 | 26 | 14 | 8 | 31.3 min |
| after 4 | 88 | 39 | 232 | 559 s | 3069 s | 408 | 188 | 18 | 6 | 5 | 30.4 min |

What changed and what was learned:

- **before**: each candidate asked twice (count, then evaluateAll); settling took four calls (busy, popup open,
  popup opening, animations).
- **after 1**: one evaluateAll per candidate describing everything (screen readers, nesting, stand-in, in a
  row), the candidates of a tier asked in parallel; settling in one look at the page. Presses got 30-45 %
  faster, but "should see a dialog" went from 56 to 295 ms: the single look came before UI5 had reacted to the
  click, so the waiting moved into the next step. And parallel queries do not help: the page runs them one at
  a time (8 field candidates at once took 500 ms each).
- **after 2**: candidates one after the other again, still one query each, the input roles merged into one
  `.or()` query (accessible names are worked out once per query); the look to settle waits two animation
  frames first and also waits for closing popups; a stand-in outside the window is scrolled into view before
  it is judged (a FileUploader click ran into the 5 s timeout).

- **after 3**: traced single features with one worker (running alone halves the times: two workers on four
  CPUs compete) and removed what waited for nothing:
  - a press in a row waited until the URL had not changed for 500 ms (for Fiori elements' sap-iapp-state):
    now only in Fiori elements apps (found by their control ids), and counted as the app's time;
  - the n-th row/button is described in the same query that finds it (no extra round trips before the click);
  - the click: when the find has just seen the element on top at its centre, enabled, in the window, the mouse
    clicks there at once (20-60 ms) instead of Playwright's click with its checks (100-300 ms);
  - settling waited for any CSS animation; UI5 fades content in even with animations off (NumericContent):
    only animations that move or resize count now;
  - a partial match waited a fixed second for an exact one; now only while the DOM is still changing
    (a MutationObserver notes the last change);
  - a link that loads another page: the look to settle waits for the load (app time) instead of failing.

  Left over 1000 ms: selects (open, settle, pick, close: about 800 ms), and steps where the app itself blocks
  the page while it re-renders (an Object Page header: one second after a 26 ms click).

- **after 4**: the limit is 1000 ms now.
  - "The 1. row" of a sap.ui.table without data (its "No data" overlay over empty rows) is not a row:
    the step waits for data, where it used to click an empty row.
  - select: on a ComboBox F4 at once after the click (a click in its text does not open the list), and
    what the find saw (MultiComboBox, the option's list) is not asked again.
  - the mouse clicks the seen point only on a page whose DOM has been still for 100 ms (an Object Page tab
    was clicked while its header still moved), and also after scrolling a field into view.
  - a link that loads another page: until UI5 shows a view there is the app's time.
  - samples whose app is slow on purpose get their own limit by tag (`@ui5StepTimeLimit:<ms>`, written by
    the generator with the reason): a mock backend with a 2 s delay, simulated card loading, a column that
    opens and changes width, a table or Object Page that re-renders completely, a popover loaded on first
    use. The steps over 1000 ms in the table above are mostly those.

The cost is mostly the browser working out selectors (30-60 ms for a role query on a large UI5 page on the
oven), less the round trip itself (5-10 ms). What is left over the limit: Playwright's own click (150-320 ms
on the oven), pressing a row, and selects that open their list by F4 after the click.

## before: sequential round trips (2026-12-09, e8b7cd7)

Raw times: [step-times/2026-12-09-before-sequential-round-trips.jsonl](step-times/2026-12-09-before-sequential-round-trips.jsonl). Milliseconds. "own" is what the step time limit counts
(page loads and UI5 busy left out), "raw" the whole step.

| | steps | mean | sd | median | p90 | p99 | max |
|---|--:|--:|--:|--:|--:|--:|--:|
| own | 6436 | 178 | 377 | 57 | 487 | 1689 | 5460 |
| raw | 6436 | 720 | 1120 | 148 | 2685 | 3978 | 8950 |
| own, per part | 6436 | 176 | 366 | 57 | 487 | 1657 | 5460 |

Per kind of step (own), most total time first:

| | steps | mean | sd | median | p90 | p99 | max |
|---|--:|--:|--:|--:|--:|--:|--:|
| I press the button "…" | 278 | 538 | 586 | 402 | 946 | 3198 | 5460 |
| I press the n. row | 221 | 667 | 451 | 542 | 1204 | 2072 | 2212 |
| I select "…" in the input "…" | 61 | 1627 | 892 | 1227 | 3179 | 3798 | 3798 |
| I should see the row "…" | 236 | 301 | 288 | 185 | 747 | 1195 | 1859 |
| I select "…" in the n. combobox | 39 | 1324 | 442 | 1130 | 2034 | 2309 | 2309 |
| I press the button "…" at the "…" | 104 | 476 | 529 | 356 | 779 | 3789 | 3860 |
| I should see the button "…" | 550 | 81 | 68 | 57 | 161 | 352 | 490 |
| I write "…" into the input "…" | 93 | 453 | 269 | 378 | 828 | 1848 | 1848 |
| I press the n. button | 64 | 583 | 436 | 477 | 1135 | 2288 | 2288 |
| I should see the title "…" | 290 | 125 | 87 | 97 | 233 | 445 | 542 |
| I press the tab "…" | 59 | 525 | 436 | 359 | 1123 | 2349 | 2349 |
| I press "…" key | 174 | 169 | 117 | 136 | 318 | 640 | 707 |
| I should see the button "…" at the "…" | 243 | 119 | 178 | 74 | 198 | 1162 | 1855 |
| I press the link "…" | 43 | 575 | 364 | 503 | 1076 | 1657 | 1657 |
| I should see the input "…" | 221 | 102 | 85 | 76 | 202 | 425 | 587 |
| I press the checkbox "…" | 30 | 741 | 478 | 626 | 1429 | 1614 | 1614 |
| I should not see a popover | 63 | 289 | 136 | 272 | 519 | 532 | 532 |
| the value of the input "…" is "…" | 119 | 130 | 95 | 104 | 237 | 553 | 699 |
| I write "…" into the n. textbox | 28 | 525 | 366 | 483 | 894 | 1800 | 1800 |
| I expect that the checkbox "…" is "…" | 31 | 439 | 577 | 111 | 1262 | 1968 | 1968 |
| I should see the title "…" at the "…" | 104 | 125 | 88 | 99 | 225 | 338 | 680 |
| I should see the tab "…" | 120 | 106 | 91 | 81 | 210 | 449 | 529 |
| I press the slider "…" | 34 | 348 | 223 | 278 | 709 | 1069 | 1069 |
| I should not see a dialog | 64 | 179 | 80 | 153 | 221 | 526 | 526 |
| I press the link "…" at the "…" | 25 | 439 | 151 | 397 | 702 | 743 | 743 |
| I should see the columns | 2 | 5032 | 73 | 5105 | 5105 | 5105 | 5105 |
| I expect that the tab "…" is "…" | 59 | 132 | 126 | 82 | 283 | 681 | 681 |
| I expect that the n. row is "…" | 67 | 115 | 74 | 79 | 223 | 321 | 321 |
| I press "…" at the "…" | 8 | 912 | 608 | 1258 | 1783 | 1783 | 1783 |
| I press the switch "…" | 15 | 457 | 282 | 377 | 957 | 1041 | 1041 |
| I write "…" into the input "…" at the "…" | 12 | 509 | 158 | 501 | 724 | 766 | 766 |
| I should see the link "…" | 66 | 91 | 100 | 64 | 169 | 703 | 703 |
| I select "…" in "…" at the "…" | 5 | 1050 | 79 | 1098 | 1125 | 1125 | 1125 |
| I press the n. switch | 12 | 412 | 341 | 275 | 962 | 1330 | 1330 |
| I should see the checkbox "…" | 35 | 138 | 119 | 97 | 287 | 487 | 487 |
| I press the n. checkbox | 14 | 333 | 181 | 291 | 412 | 932 | 932 |
| I add the product "…" in the category "…" | 2 | 2175 | 7 | 2182 | 2182 | 2182 | 2182 |
| I press the radio "…" | 11 | 379 | 219 | 327 | 552 | 1010 | 1010 |
| I should see the slider "…" | 36 | 101 | 90 | 77 | 220 | 416 | 416 |
| I should see a dialog | 65 | 56 | 142 | 27 | 78 | 1128 | 1128 |
| I expect that the switch "…" is "…" | 16 | 219 | 300 | 109 | 443 | 1304 | 1304 |
| I should see the text "…" at the "…" | 5 | 694 | 485 | 1061 | 1129 | 1129 | 1129 |
| I select "…" in "…" | 2 | 1549 | 17 | 1566 | 1566 | 1566 | 1566 |
| I should see the link "…" at the "…" | 25 | 116 | 69 | 94 | 238 | 267 | 267 |
| I write "…" into "…" | 6 | 429 | 103 | 485 | 567 | 567 | 567 |
| I press the tab "…" at the "…" | 5 | 497 | 112 | 483 | 655 | 655 | 655 |
| I should see a popover | 63 | 36 | 47 | 20 | 57 | 228 | 228 |
| no errors occurred | 1095 | 2 | 2 | 1 | 3 | 10 | 17 |
| I press the slider "…" at the "…" | 6 | 294 | 153 | 373 | 541 | 541 | 541 |
| I should see the rows | 1 | 1730 | 0 | 1730 | 1730 | 1730 | 1730 |
| I expect that the button "…" is "…" | 16 | 108 | 93 | 80 | 311 | 371 | 371 |
| I should see the radio "…" | 12 | 136 | 131 | 78 | 288 | 490 | 490 |
| I press the searchbox "…" | 2 | 793 | 87 | 880 | 880 | 880 | 880 |
| I should see the input "…" at the "…" | 15 | 101 | 74 | 73 | 201 | 300 | 300 |
| the value of the n. textbox is "…" | 25 | 61 | 32 | 52 | 111 | 135 | 135 |
| I press the n. tab | 4 | 374 | 136 | 393 | 554 | 554 | 554 |
| I should see rows | 4 | 367 | 312 | 291 | 896 | 896 | 896 |
| I should see the switch "…" | 15 | 94 | 51 | 79 | 182 | 202 | 202 |
| the value of the input "…" at the "…" is "…" | 11 | 126 | 66 | 109 | 204 | 269 | 269 |
| the value of "…" is "…" | 9 | 150 | 107 | 96 | 340 | 340 | 340 |
| I press the n. slider | 5 | 259 | 76 | 240 | 393 | 393 | 393 |
| the value of the n. combobox is "…" | 20 | 63 | 35 | 52 | 122 | 152 | 152 |
| I open the toolbar overflow if present | 1 | 1242 | 0 | 1242 | 1242 | 1242 | 1242 |
| I expect that the radio "…" is "…" | 12 | 101 | 59 | 73 | 178 | 232 | 232 |
| I write "…" into "…" at the "…" | 3 | 398 | 88 | 408 | 501 | 501 | 501 |
| I expect that the n. checkbox is "…" | 14 | 76 | 49 | 72 | 153 | 196 | 196 |
| I expect that the button "…" at the "…" is "…" | 9 | 116 | 55 | 97 | 211 | 211 | 211 |
| I write "…" into the n. input | 3 | 339 | 120 | 397 | 447 | 447 | 447 |
| I write "…" | 3 | 323 | 186 | 203 | 586 | 586 | 586 |
| I should see the tab "…" at the "…" | 10 | 95 | 47 | 104 | 191 | 191 | 191 |
| I press the checkbox "…" in the row "…" | 1 | 876 | 0 | 876 | 876 | 876 | 876 |
| I press the n. radio | 1 | 818 | 0 | 818 | 818 | 818 | 818 |
| I press the checkbox "…" in the n. row | 1 | 739 | 0 | 739 | 739 | 739 | 739 |
| I should see the row "…" at the "…" | 1 | 726 | 0 | 726 | 726 | 726 | 726 |
| I expect that the n. switch is "…" | 12 | 56 | 45 | 42 | 71 | 201 | 201 |
| I should see the text "…" in the n. row | 2 | 331 | 23 | 354 | 354 | 354 | 354 |
| I press the option "…" | 1 | 645 | 0 | 645 | 645 | 645 | 645 |
| the value of "…" at the "…" is "…" | 5 | 128 | 56 | 163 | 189 | 189 | 189 |
| I remember the value of "…" as "…" | 3 | 187 | 122 | 169 | 344 | 344 | 344 |
| I expect that the input "…" is "…" | 4 | 124 | 62 | 134 | 214 | 214 | 214 |
| I write "…" into the n. searchbox | 1 | 454 | 0 | 454 | 454 | 454 | 454 |
| I expect that the tab "…" at the "…" is "…" | 5 | 89 | 43 | 83 | 168 | 168 | 168 |
| I should see the text "…" | 5 | 72 | 26 | 64 | 112 | 112 | 112 |
| I should see the slider "…" at the "…" | 6 | 52 | 32 | 43 | 119 | 119 | 119 |
| I press the n. item at the "…" | 1 | 291 | 0 | 291 | 291 | 291 | 291 |
| I press the textbox "…" | 1 | 257 | 0 | 257 | 257 | 257 | 257 |
| I press the n. combobox | 1 | 244 | 0 | 244 | 244 | 244 | 244 |
| I expect that the n. radio is "…" | 1 | 223 | 0 | 223 | 223 | 223 | 223 |
| I press the n. button at the "…" | 1 | 210 | 0 | 210 | 210 | 210 | 210 |
| the value of the n. input is "…" | 4 | 50 | 20 | 48 | 82 | 82 | 82 |
| I use a "…" | 3 | 65 | 80 | 9 | 179 | 179 | 179 |
| I expect that the slider "…" is "…" | 2 | 87 | 35 | 121 | 121 | 121 | 121 |
| I expect that "…" is "…" | 3 | 53 | 19 | 40 | 79 | 79 | 79 |
| I should see n items | 1 | 133 | 0 | 133 | 133 | 133 | 133 |
| I hover over the button "…" | 1 | 124 | 0 | 124 | 124 | 124 | 124 |
| I navigate to the site "…" | 3 | 41 | 31 | 51 | 73 | 73 | 73 |
| I should not see the button "…" | 1 | 95 | 0 | 95 | 95 | 95 | 95 |
| I should see an option | 1 | 95 | 0 | 95 | 95 | 95 | 95 |
| I remember the value of the n. text in the n. row as "…" | 1 | 92 | 0 | 92 | 92 | 92 | 92 |
| I expect that the n. tab is "…" | 1 | 76 | 0 | 76 | 76 | 76 | 76 |
| I should not see the button "…" at the "…" | 1 | 66 | 0 | 66 | 66 | 66 | 66 |
| I remember the ID of "…" as "…" | 1 | 55 | 0 | 55 | 55 | 55 | 55 |
| the value of the n. searchbox is "…" | 1 | 33 | 0 | 33 | 33 | 33 | 33 |
| I should see a text at the "…" | 2 | 16 | 2 | 17 | 17 | 17 | 17 |
| I should see n rows | 1 | 28 | 0 | 28 | 28 | 28 | 28 |
| I look at the "…" | 1 | 27 | 0 | 27 | 27 | 27 | 27 |
| the URL should contain "…" | 2 | 4 | 1 | 4 | 4 | 4 | 4 |
| I am logged in as "…" | 1 | 4 | 0 | 4 | 4 | 4 | 4 |
| I look at the whole page | 1 | 1 | 0 | 1 | 1 | 1 | 1 |
| I open the site "…" with the parameters: "…" | 1 | 1 | 0 | 1 | 1 | 1 | 1 |
| I open the site "…" | 1230 | -12 | 235 | 0 | 1 | 2 | 8 |

Slowest steps (own):

| own | raw | parts | step | feature |
|--:|--:|--:|---|---|
| 5460 | 5460 | 1 | I press the button "Cover photo" | test/features/samples/sap.m/WizardCurrentStep.feature.spec.js |
| 5419 | 5419 | 1 | I press the button "Cover photo" | test/features/samples/sap.m/WizardCurrentStep.feature.spec.js |
| 5105 | 5105 | 3 | I should see the columns | test/features/steps/tables.feature.spec.js |
| 4959 | 4959 | 3 | I should see the columns | test/features/steps/tables.feature.spec.js |
| 3860 | 3860 | 1 | I press the button "Use Title on the Left" at the "page header" | test/features/samples/sap.uxap/ObjectPageSubSectionSized.feature.spec.js |
| 3798 | 3798 | 1 | I select "Block" in the input "Popin layout options" | test/features/samples/sap.uxap/ObjectPageSubSectionHiddenTitle.feature.spec.js |
| 3789 | 3789 | 1 | I press the button "Use Title on the Left" at the "page header" | test/features/samples/sap.uxap/ObjectPageSubSectionSized.feature.spec.js |
| 3728 | 3728 | 1 | I select "None" in the input "Hide columns with importance" | test/features/samples/sap.m/TableAutoPopin.feature.spec.js |
| 3663 | 3663 | 1 | I select "None" in the input "Hide columns with importance" | test/features/samples/sap.m/TableAutoPopin.feature.spec.js |
| 3373 | 3373 | 1 | I select "Block" in the input "Popin layout options" | test/features/samples/sap.m/FacetFilterLight.feature.spec.js |
| 3358 | 3358 | 1 | I select "Block" in the input "Popin layout options" | test/features/samples/sap.m/FacetFilterLight.feature.spec.js |
| 3322 | 3322 | 1 | I select "Block" in the input "Popin layout options" | test/features/samples/sap.m/FacetFilterSimple.feature.spec.js |
| 3198 | 3198 | 1 | I press the button "Loading time Start loading" | test/features/samples/sap.ui.integration/CardsLoading.feature.spec.js |
| 3179 | 3179 | 1 | I select "Block" in the input "Popin layout options" | test/features/samples/sap.uxap/ObjectPageSubSectionHiddenTitle.feature.spec.js |
| 3129 | 3129 | 1 | I select "Block" in the input "Popin layout options" | test/features/samples/sap.m/Table.feature.spec.js |

## after 1: parallel finds, one look to settle (2026-12-09, e8b7cd7 + uncommitted changes)

Raw times: [step-times/2026-12-09-after-1-parallel-finds-one-look-to-settle.jsonl](step-times/2026-12-09-after-1-parallel-finds-one-look-to-settle.jsonl). Milliseconds. "own" is what the step time limit counts
(page loads and UI5 busy left out), "raw" the whole step.

| | steps | mean | sd | median | p90 | p99 | max |
|---|--:|--:|--:|--:|--:|--:|--:|
| own | 6444 | 148 | 385 | 51 | 376 | 1455 | 10196 |
| raw | 6444 | 762 | 1528 | 112 | 2817 | 5317 | 30536 |
| own, per part | 6444 | 147 | 381 | 51 | 376 | 1417 | 10196 |

Per kind of step (own), most total time first:

| | steps | mean | sd | median | p90 | p99 | max |
|---|--:|--:|--:|--:|--:|--:|--:|
| I press the n. row | 219 | 589 | 427 | 517 | 1018 | 2137 | 2855 |
| I press the button "…" | 279 | 325 | 513 | 188 | 570 | 2336 | 5234 |
| I select "…" in the input "…" | 59 | 1436 | 808 | 1139 | 2725 | 3750 | 3750 |
| I should see the row "…" | 233 | 223 | 287 | 123 | 469 | 1147 | 3028 |
| I should see the button "…" | 547 | 77 | 95 | 54 | 146 | 357 | 1669 |
| I write "…" into the input "…" | 92 | 397 | 274 | 301 | 733 | 1820 | 1820 |
| I press the button "…" at the "…" | 105 | 325 | 443 | 215 | 513 | 2750 | 3317 |
| I press the n. button | 64 | 493 | 388 | 376 | 1013 | 1678 | 1678 |
| the value of the input "…" is "…" | 119 | 235 | 193 | 166 | 495 | 988 | 1024 |
| I should see the button "…" at the "…" | 248 | 107 | 165 | 68 | 174 | 1176 | 1637 |
| I select "…" in the n. combobox | 32 | 822 | 156 | 808 | 1006 | 1429 | 1429 |
| I should see the title "…" | 288 | 87 | 75 | 64 | 165 | 430 | 624 |
| I should see the checkbox "…" | 34 | 674 | 2367 | 74 | 233 | 10196 | 10196 |
| I should see the input "…" | 220 | 102 | 88 | 75 | 193 | 481 | 630 |
| I press the tab "…" | 59 | 353 | 386 | 232 | 843 | 2239 | 2239 |
| I press "…" key | 176 | 116 | 100 | 73 | 284 | 419 | 509 |
| I should see a popover | 65 | 313 | 1241 | 38 | 423 | 10005 | 10005 |
| I should see a dialog | 67 | 295 | 352 | 173 | 721 | 1522 | 1522 |
| I expect that the checkbox "…" is "…" | 33 | 470 | 603 | 117 | 1503 | 1853 | 1853 |
| I should not see a popover | 63 | 233 | 175 | 165 | 464 | 506 | 506 |
| I press the link "…" | 42 | 335 | 257 | 287 | 660 | 1416 | 1416 |
| I should see the title "…" at the "…" | 106 | 125 | 155 | 89 | 208 | 1024 | 1242 |
| I press the checkbox "…" | 30 | 438 | 332 | 355 | 936 | 991 | 991 |
| I expect that the n. row is "…" | 67 | 148 | 106 | 130 | 305 | 667 | 667 |
| I should see the tab "…" | 120 | 73 | 61 | 55 | 137 | 319 | 339 |
| I write "…" into the n. textbox | 27 | 306 | 232 | 220 | 439 | 1171 | 1171 |
| I press the link "…" at the "…" | 25 | 285 | 129 | 271 | 448 | 595 | 595 |
| I should not see a dialog | 66 | 102 | 86 | 82 | 154 | 708 | 708 |
| I expect that the tab "…" is "…" | 59 | 114 | 87 | 77 | 270 | 463 | 463 |
| I press the slider "…" | 34 | 183 | 124 | 149 | 267 | 667 | 667 |
| I expect that the switch "…" is "…" | 17 | 352 | 473 | 129 | 1400 | 1726 | 1726 |
| I select "…" in "…" at the "…" | 5 | 1074 | 216 | 1076 | 1338 | 1338 | 1338 |
| I should see the text "…" at the "…" | 6 | 811 | 560 | 1075 | 1523 | 1523 | 1523 |
| I write "…" into the input "…" at the "…" | 12 | 389 | 190 | 380 | 602 | 830 | 830 |
| I should see the columns | 2 | 2182 | 1916 | 4097 | 4097 | 4097 | 4097 |
| I press the switch "…" | 16 | 272 | 181 | 213 | 567 | 684 | 684 |
| I add the product "…" in the category "…" | 2 | 2075 | 25 | 2100 | 2100 | 2100 | 2100 |
| I should see the link "…" | 66 | 60 | 57 | 44 | 117 | 364 | 364 |
| I press the n. switch | 12 | 319 | 262 | 215 | 890 | 902 | 902 |
| I select "…" in "…" | 2 | 1712 | 11 | 1722 | 1722 | 1722 | 1722 |
| I press "…" at the "…" | 6 | 549 | 348 | 333 | 1078 | 1078 | 1078 |
| I press the n. checkbox | 14 | 229 | 78 | 227 | 357 | 385 | 385 |
| the value of the input "…" at the "…" is "…" | 11 | 247 | 141 | 222 | 357 | 621 | 621 |
| I press the radio "…" | 11 | 245 | 126 | 230 | 383 | 539 | 539 |
| I should see the slider "…" | 36 | 73 | 70 | 51 | 131 | 364 | 364 |
| I open the toolbar overflow if present | 2 | 1216 | 52 | 1268 | 1268 | 1268 | 1268 |
| I write "…" into "…" | 6 | 396 | 191 | 427 | 684 | 684 | 684 |
| I should see the link "…" at the "…" | 25 | 89 | 60 | 64 | 177 | 223 | 223 |
| no errors occurred | 1110 | 2 | 2 | 1 | 4 | 9 | 25 |
| I should see the input "…" at the "…" | 16 | 131 | 78 | 108 | 252 | 269 | 269 |
| the value of the n. textbox is "…" | 26 | 71 | 80 | 43 | 148 | 436 | 436 |
| I should see the rows | 1 | 1669 | 0 | 1669 | 1669 | 1669 | 1669 |
| I expect that the button "…" at the "…" is "…" | 9 | 185 | 144 | 143 | 551 | 551 | 551 |
| I expect that the radio "…" is "…" | 12 | 125 | 108 | 100 | 345 | 367 | 367 |
| I press the tab "…" at the "…" | 5 | 295 | 153 | 269 | 566 | 566 | 566 |
| I expect that the button "…" is "…" | 16 | 89 | 45 | 78 | 173 | 182 | 182 |
| I should see rows | 4 | 357 | 291 | 368 | 826 | 826 | 826 |
| the value of "…" is "…" | 9 | 156 | 53 | 151 | 237 | 237 | 237 |
| I go back | 1 | 1396 | 0 | 1396 | 1396 | 1396 | 1396 |
| I write "…" into "…" at the "…" | 3 | 463 | 182 | 582 | 602 | 602 | 602 |
| I should see the switch "…" | 15 | 90 | 83 | 62 | 262 | 305 | 305 |
| I press the slider "…" at the "…" | 6 | 197 | 95 | 163 | 360 | 360 | 360 |
| I press the n. slider | 5 | 234 | 48 | 242 | 289 | 289 | 289 |
| the value of "…" at the "…" is "…" | 5 | 226 | 101 | 269 | 345 | 345 | 345 |
| the value of the n. combobox is "…" | 20 | 56 | 38 | 45 | 81 | 206 | 206 |
| I press the searchbox "…" | 2 | 555 | 177 | 732 | 732 | 732 | 732 |
| I expect that the n. checkbox is "…" | 14 | 78 | 38 | 57 | 129 | 153 | 153 |
| I should see the radio "…" | 12 | 89 | 75 | 65 | 171 | 295 | 295 |
| I should see the text "…" in the n. row | 3 | 347 | 167 | 232 | 583 | 583 | 583 |
| I write "…" into the n. input | 3 | 331 | 23 | 332 | 358 | 358 | 358 |
| I press the n. tab | 4 | 241 | 93 | 226 | 394 | 394 | 394 |
| I expect that the n. switch is "…" | 12 | 79 | 70 | 55 | 120 | 300 | 300 |
| I press the n. radio | 1 | 727 | 0 | 727 | 727 | 727 | 727 |
| I should see the tab "…" at the "…" | 10 | 70 | 40 | 82 | 132 | 132 | 132 |
| I should see the row "…" at the "…" | 1 | 603 | 0 | 603 | 603 | 603 | 603 |
| I expect that "…" is "…" | 3 | 196 | 112 | 121 | 354 | 354 | 354 |
| I remember the value of "…" as "…" | 3 | 194 | 103 | 155 | 336 | 336 | 336 |
| I press the option "…" | 1 | 502 | 0 | 502 | 502 | 502 | 502 |
| I expect that the tab "…" at the "…" is "…" | 5 | 100 | 93 | 58 | 286 | 286 | 286 |
| I expect that the input "…" is "…" | 4 | 118 | 57 | 148 | 196 | 196 | 196 |
| I press the checkbox "…" in the row "…" | 1 | 464 | 0 | 464 | 464 | 464 | 464 |
| I press the checkbox "…" in the n. row | 1 | 452 | 0 | 452 | 452 | 452 | 452 |
| I write "…" | 3 | 114 | 80 | 74 | 226 | 226 | 226 |
| I press the n. button at the "…" | 1 | 295 | 0 | 295 | 295 | 295 | 295 |
| I should see n items | 1 | 294 | 0 | 294 | 294 | 294 | 294 |
| I write "…" into the n. searchbox | 1 | 288 | 0 | 288 | 288 | 288 | 288 |
| the value of the n. input is "…" | 4 | 70 | 27 | 57 | 117 | 117 | 117 |
| I use a "…" | 3 | 92 | 47 | 62 | 159 | 159 | 159 |
| I should see the text "…" | 5 | 49 | 28 | 44 | 102 | 102 | 102 |
| I press the n. combobox | 1 | 207 | 0 | 207 | 207 | 207 | 207 |
| I should see the slider "…" at the "…" | 6 | 34 | 14 | 30 | 55 | 55 | 55 |
| I press the n. item at the "…" | 1 | 165 | 0 | 165 | 165 | 165 | 165 |
| I expect that the slider "…" is "…" | 2 | 80 | 13 | 92 | 92 | 92 | 92 |
| I remember the ID of "…" as "…" | 1 | 133 | 0 | 133 | 133 | 133 | 133 |
| I remember the value of the n. text in the n. row as "…" | 1 | 118 | 0 | 118 | 118 | 118 | 118 |
| I expect that the n. radio is "…" | 1 | 117 | 0 | 117 | 117 | 117 | 117 |
| I press the textbox "…" | 1 | 107 | 0 | 107 | 107 | 107 | 107 |
| I should see n rows | 1 | 105 | 0 | 105 | 105 | 105 | 105 |
| I hover over the button "…" | 1 | 102 | 0 | 102 | 102 | 102 | 102 |
| I should not see the button "…" | 1 | 100 | 0 | 100 | 100 | 100 | 100 |
| I should not see the button "…" at the "…" | 1 | 75 | 0 | 75 | 75 | 75 | 75 |
| I should see an option | 1 | 69 | 0 | 69 | 69 | 69 | 69 |
| I navigate to the site "…" | 3 | 18 | 18 | 10 | 43 | 43 | 43 |
| I should see a text at the "…" | 2 | 23 | 7 | 30 | 30 | 30 | 30 |
| the URL should contain "…" | 4 | 8 | 9 | 4 | 24 | 24 | 24 |
| the value of the n. searchbox is "…" | 1 | 31 | 0 | 31 | 31 | 31 | 31 |
| I expect that the n. tab is "…" | 1 | 30 | 0 | 30 | 30 | 30 | 30 |
| I look at the "…" | 1 | 25 | 0 | 25 | 25 | 25 | 25 |
| I am logged in as "…" | 1 | 12 | 0 | 12 | 12 | 12 | 12 |
| I look at the whole page | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| I open the site "…" with the parameters: "…" | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| I open the site "…" | 1220 | -11 | 230 | 0 | 1 | 2 | 11 |

Slowest steps (own):

| own | raw | parts | step | feature |
|--:|--:|--:|---|---|
| 10196 | 10196 | 1 | I should see the checkbox "Select All" | test/features/samples/sap.m/TableMultiSelectMode.feature.spec.js |
| 10080 | 10080 | 1 | I should see the checkbox "Select All" | test/features/samples/sap.m/TableMultiSelectMode.feature.spec.js |
| 10005 | 10005 | 1 | I should see a popover | test/features/samples/sap.m/AvatarActiveState.feature.spec.js |
| 5234 | 5234 | 1 | I press the button "Cover photo" | test/features/samples/sap.m/WizardCurrentStep.feature.spec.js |
| 5181 | 5181 | 1 | I press the button "Cover photo" | test/features/samples/sap.m/WizardCurrentStep.feature.spec.js |
| 4097 | 4097 | 3 | I should see the columns | test/features/steps/tables.feature.spec.js |
| 3750 | 3750 | 1 | I select "None" in the input "Hide columns with importance" | test/features/samples/sap.m/TableAutoPopin.feature.spec.js |
| 3666 | 3666 | 1 | I select "None" in the input "Hide columns with importance" | test/features/samples/sap.m/TableAutoPopin.feature.spec.js |
| 3317 | 3317 | 1 | I press the button "Use Title on the Left" at the "page header" | test/features/samples/sap.uxap/ObjectPageSubSectionSized.feature.spec.js |
| 3028 | 3028 | 1 | I should see the row "Notebook Basic 15" | test/features/samples/sap.f/DynamicPageAnalyticalTable.feature.spec.js |
| 3010 | 3010 | 1 | I select "Block" in the input "Popin layout options" | test/features/samples/sap.m/FacetFilterCustomFilters.feature.spec.js |
| 2901 | 2901 | 1 | I select "Block" in the input "Popin layout options" | test/features/samples/sap.m/FacetFilterCustomFilters.feature.spec.js |
| 2855 | 2855 | 1 | I press the 1. row | test/features/samples/sap.f/DynamicPageAnalyticalTable.feature.spec.js |
| 2797 | 2797 | 1 | I select "Block" in the input "Popin layout options" | test/features/samples/sap.uxap/ObjectPageSubSectionHiddenTitle.feature.spec.js |
| 2750 | 2750 | 1 | I press the button "Use Title on the Left" at the "page header" | test/features/samples/sap.uxap/ObjectPageSubSectionSized.feature.spec.js |

## after 2: one query per candidate, one look to settle (2026-12-10, e8b7cd7 + uncommitted changes)

Raw times: [step-times/2026-12-10-after-2-one-query-per-candidate-one-look-to-settle.jsonl](step-times/2026-12-10-after-2-one-query-per-candidate-one-look-to-settle.jsonl). Milliseconds. "own" is what the step time limit counts
(page loads and UI5 busy left out), "raw" the whole step.

| | steps | mean | sd | median | p90 | p99 | max |
|---|--:|--:|--:|--:|--:|--:|--:|
| own | 6400 | 141 | 302 | 46 | 378 | 1306 | 3847 |
| raw | 6400 | 681 | 1116 | 115 | 2641 | 3990 | 8389 |
| own, per part | 6400 | 140 | 297 | 46 | 378 | 1282 | 3061 |

Per kind of step (own), most total time first:

| | steps | mean | sd | median | p90 | p99 | max |
|---|--:|--:|--:|--:|--:|--:|--:|
| I press the n. row | 219 | 626 | 484 | 488 | 1133 | 2283 | 3028 |
| I press the button "…" | 275 | 364 | 300 | 268 | 715 | 1582 | 2402 |
| I select "…" in the input "…" | 58 | 1309 | 679 | 975 | 2646 | 3061 | 3061 |
| I should see the row "…" | 231 | 245 | 232 | 146 | 595 | 1033 | 1345 |
| I write "…" into the input "…" | 93 | 419 | 316 | 330 | 792 | 2194 | 2194 |
| I press the button "…" at the "…" | 104 | 356 | 362 | 279 | 597 | 1921 | 3044 |
| I select "…" in the n. combobox | 34 | 1046 | 274 | 1045 | 1426 | 1873 | 1873 |
| I should see the button "…" | 538 | 65 | 70 | 47 | 126 | 289 | 1071 |
| I press "…" key | 175 | 186 | 129 | 166 | 318 | 654 | 725 |
| I press the n. button | 63 | 512 | 343 | 399 | 1012 | 1730 | 1730 |
| I should see the title "…" | 285 | 91 | 64 | 74 | 169 | 362 | 406 |
| I should see the button "…" at the "…" | 243 | 93 | 167 | 57 | 159 | 1147 | 1693 |
| I press the tab "…" | 59 | 375 | 364 | 258 | 736 | 1982 | 1982 |
| I press the link "…" | 43 | 435 | 286 | 401 | 695 | 1556 | 1556 |
| I should see the input "…" | 214 | 84 | 79 | 54 | 173 | 404 | 480 |
| I expect that the checkbox "…" is "…" | 33 | 495 | 610 | 129 | 1622 | 1810 | 1810 |
| I press the checkbox "…" | 30 | 447 | 297 | 353 | 967 | 1109 | 1109 |
| the value of the input "…" is "…" | 120 | 107 | 70 | 94 | 193 | 320 | 510 |
| I should see the title "…" at the "…" | 104 | 102 | 69 | 85 | 186 | 350 | 364 |
| I write "…" into the n. textbox | 27 | 371 | 211 | 307 | 619 | 1151 | 1151 |
| I should not see a dialog | 66 | 143 | 91 | 118 | 218 | 501 | 501 |
| I should see the tab "…" | 120 | 74 | 64 | 51 | 161 | 319 | 326 |
| I expect that the n. row is "…" | 67 | 123 | 85 | 95 | 214 | 595 | 595 |
| I expect that the tab "…" is "…" | 59 | 135 | 118 | 85 | 350 | 509 | 509 |
| I press the slider "…" | 34 | 229 | 166 | 166 | 460 | 886 | 886 |
| I press the link "…" at the "…" | 25 | 272 | 124 | 254 | 476 | 530 | 530 |
| I should not see a popover | 63 | 98 | 28 | 87 | 144 | 203 | 203 |
| I write "…" into the input "…" at the "…" | 12 | 451 | 154 | 503 | 578 | 719 | 719 |
| I expect that the switch "…" is "…" | 17 | 314 | 509 | 123 | 1547 | 1791 | 1791 |
| I select "…" in "…" at the "…" | 5 | 1015 | 79 | 978 | 1111 | 1111 | 1111 |
| I press the switch "…" | 16 | 294 | 201 | 220 | 704 | 784 | 784 |
| I press the n. checkbox | 14 | 332 | 159 | 320 | 464 | 768 | 768 |
| I should see a dialog | 66 | 66 | 134 | 28 | 142 | 973 | 973 |
| I should see the columns | 2 | 2063 | 1784 | 3847 | 3847 | 3847 | 3847 |
| I press the n. switch | 12 | 308 | 146 | 269 | 392 | 733 | 733 |
| I should see the link "…" | 66 | 56 | 42 | 46 | 114 | 230 | 230 |
| I press "…" at the "…" | 6 | 566 | 395 | 473 | 1128 | 1128 | 1128 |
| I add the product "…" in the category "…" | 2 | 1688 | 102 | 1790 | 1790 | 1790 | 1790 |
| I should see the text "…" at the "…" | 5 | 654 | 497 | 1027 | 1103 | 1103 | 1103 |
| I should see the checkbox "…" | 34 | 94 | 74 | 80 | 230 | 269 | 269 |
| I press the radio "…" | 11 | 286 | 139 | 265 | 418 | 596 | 596 |
| I should see the slider "…" | 36 | 84 | 65 | 59 | 167 | 243 | 243 |
| I should see a popover | 63 | 47 | 67 | 22 | 115 | 358 | 358 |
| I should see the link "…" at the "…" | 25 | 117 | 72 | 111 | 199 | 288 | 288 |
| no errors occurred | 1112 | 2 | 2 | 1 | 4 | 9 | 18 |
| the value of the n. textbox is "…" | 26 | 81 | 97 | 48 | 137 | 535 | 535 |
| I press the tab "…" at the "…" | 5 | 341 | 192 | 277 | 718 | 718 | 718 |
| I expect that the button "…" is "…" | 16 | 102 | 96 | 62 | 182 | 430 | 430 |
| I write "…" into "…" | 6 | 264 | 87 | 264 | 423 | 423 | 423 |
| I press the slider "…" at the "…" | 6 | 257 | 125 | 277 | 466 | 466 | 466 |
| I should see rows | 4 | 344 | 291 | 332 | 820 | 820 | 820 |
| the value of the n. combobox is "…" | 20 | 67 | 28 | 66 | 123 | 134 | 134 |
| I press the n. tab | 4 | 335 | 129 | 360 | 511 | 511 | 511 |
| the value of the input "…" at the "…" is "…" | 11 | 121 | 53 | 121 | 175 | 258 | 258 |
| I should see the input "…" at the "…" | 15 | 85 | 53 | 65 | 162 | 204 | 204 |
| I should see the rows | 1 | 1258 | 0 | 1258 | 1258 | 1258 | 1258 |
| I press the n. slider | 5 | 230 | 97 | 164 | 389 | 389 | 389 |
| I select "…" in "…" | 1 | 1114 | 0 | 1114 | 1114 | 1114 | 1114 |
| I expect that the radio "…" is "…" | 12 | 90 | 62 | 64 | 140 | 253 | 253 |
| I press the searchbox "…" | 2 | 533 | 202 | 735 | 735 | 735 | 735 |
| I expect that the n. checkbox is "…" | 14 | 74 | 33 | 72 | 123 | 150 | 150 |
| I write "…" into "…" at the "…" | 3 | 340 | 111 | 361 | 464 | 464 | 464 |
| I go back | 1 | 990 | 0 | 990 | 990 | 990 | 990 |
| I should see the switch "…" | 14 | 69 | 57 | 43 | 178 | 201 | 201 |
| the value of "…" is "…" | 10 | 92 | 39 | 88 | 164 | 164 | 164 |
| I open the toolbar overflow if present | 1 | 919 | 0 | 919 | 919 | 919 | 919 |
| I should see the text "…" in the n. row | 3 | 292 | 140 | 336 | 437 | 437 | 437 |
| I should see the radio "…" | 12 | 68 | 50 | 63 | 81 | 219 | 219 |
| I press the option "…" | 1 | 763 | 0 | 763 | 763 | 763 | 763 |
| I expect that the n. switch is "…" | 12 | 58 | 43 | 41 | 94 | 183 | 183 |
| I should see the row "…" at the "…" | 1 | 651 | 0 | 651 | 651 | 651 | 651 |
| I expect that the button "…" at the "…" is "…" | 9 | 72 | 32 | 60 | 146 | 146 | 146 |
| I write "…" | 3 | 208 | 181 | 94 | 464 | 464 | 464 |
| I press the checkbox "…" in the row "…" | 1 | 620 | 0 | 620 | 620 | 620 | 620 |
| I press the checkbox "…" in the n. row | 1 | 618 | 0 | 618 | 618 | 618 | 618 |
| I press the n. radio | 1 | 595 | 0 | 595 | 595 | 595 | 595 |
| the value of "…" at the "…" is "…" | 5 | 108 | 86 | 48 | 260 | 260 | 260 |
| I write "…" into the n. input | 3 | 179 | 12 | 173 | 196 | 196 | 196 |
| I remember the value of "…" as "…" | 3 | 170 | 80 | 182 | 261 | 261 | 261 |
| I use a "…" | 3 | 162 | 206 | 25 | 454 | 454 | 454 |
| I should see the tab "…" at the "…" | 10 | 46 | 21 | 43 | 82 | 82 | 82 |
| I expect that the input "…" is "…" | 4 | 102 | 44 | 89 | 177 | 177 | 177 |
| I expect that the tab "…" at the "…" is "…" | 5 | 78 | 25 | 66 | 124 | 124 | 124 |
| I expect that the n. radio is "…" | 1 | 358 | 0 | 358 | 358 | 358 | 358 |
| I press the textbox "…" | 1 | 321 | 0 | 321 | 321 | 321 | 321 |
| I press the n. button at the "…" | 1 | 283 | 0 | 283 | 283 | 283 | 283 |
| the value of the n. input is "…" | 4 | 67 | 20 | 76 | 85 | 85 | 85 |
| I expect that the slider "…" is "…" | 2 | 130 | 31 | 161 | 161 | 161 | 161 |
| I should see the slider "…" at the "…" | 6 | 41 | 22 | 42 | 77 | 77 | 77 |
| I remember the value of the n. text in the n. row as "…" | 1 | 234 | 0 | 234 | 234 | 234 | 234 |
| I should see the text "…" | 5 | 40 | 19 | 39 | 71 | 71 | 71 |
| I write "…" into the n. searchbox | 1 | 194 | 0 | 194 | 194 | 194 | 194 |
| I press the n. item at the "…" | 1 | 187 | 0 | 187 | 187 | 187 | 187 |
| I expect that "…" is "…" | 3 | 49 | 17 | 39 | 72 | 72 | 72 |
| I press the n. combobox | 1 | 126 | 0 | 126 | 126 | 126 | 126 |
| I should not see the button "…" | 1 | 125 | 0 | 125 | 125 | 125 | 125 |
| I hover over the button "…" | 1 | 103 | 0 | 103 | 103 | 103 | 103 |
| I should not see the button "…" at the "…" | 1 | 98 | 0 | 98 | 98 | 98 | 98 |
| I should see n items | 1 | 97 | 0 | 97 | 97 | 97 | 97 |
| I navigate to the site "…" | 3 | 21 | 15 | 31 | 32 | 32 | 32 |
| I remember the ID of "…" as "…" | 1 | 49 | 0 | 49 | 49 | 49 | 49 |
| I should see n rows | 1 | 38 | 0 | 38 | 38 | 38 | 38 |
| I expect that the n. tab is "…" | 1 | 37 | 0 | 37 | 37 | 37 | 37 |
| I should see an option | 1 | 36 | 0 | 36 | 36 | 36 | 36 |
| I should see a text at the "…" | 2 | 17 | 1 | 18 | 18 | 18 | 18 |
| the value of the n. searchbox is "…" | 1 | 30 | 0 | 30 | 30 | 30 | 30 |
| the URL should contain "…" | 4 | 3 | 2 | 2 | 6 | 6 | 6 |
| I am logged in as "…" | 1 | 11 | 0 | 11 | 11 | 11 | 11 |
| I look at the "…" | 1 | 8 | 0 | 8 | 8 | 8 | 8 |
| I look at the whole page | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| I open the site "…" with the parameters: "…" | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| I open the site "…" | 1211 | -12 | 244 | 0 | 1 | 2 | 6 |

Slowest steps (own):

| own | raw | parts | step | feature |
|--:|--:|--:|---|---|
| 3847 | 3847 | 3 | I should see the columns | test/features/steps/tables.feature.spec.js |
| 3061 | 3061 | 1 | I select "None" in the input "Hide columns with importance" | test/features/samples/sap.m/TableAutoPopin.feature.spec.js |
| 3044 | 3044 | 1 | I press the button "Use Title on the Left" at the "page header" | test/features/samples/sap.uxap/ObjectPageSubSectionSized.feature.spec.js |
| 3028 | 3028 | 1 | I press the 1. row | test/features/samples/sap.f/FlexibleColumnLayoutWithFullscreenPage.feature.spec.js |
| 2858 | 2858 | 1 | I press the 1. row | test/features/samples/sap.f/FlexibleColumnLayoutWithFullscreenPage.feature.spec.js |
| 2784 | 2784 | 1 | I select "None" in the input "Hide columns with importance" | test/features/samples/sap.m/TableAutoPopin.feature.spec.js |
| 2773 | 2773 | 1 | I select "Block" in the input "Popin layout options" | test/features/samples/sap.uxap/ObjectPageSubSectionHiddenTitle.feature.spec.js |
| 2710 | 2710 | 1 | I select "Block" in the input "Popin layout options" | test/features/samples/sap.uxap/ObjectPageSubSectionHiddenTitle.feature.spec.js |
| 2662 | 2662 | 1 | I select "Block" in the input "Popin layout options" | test/features/samples/sap.m/FacetFilterLight.feature.spec.js |
| 2646 | 2646 | 1 | I select "Block" in the input "Popin layout options" | test/features/samples/sap.m/FacetFilterCustomFilters.feature.spec.js |
| 2424 | 2424 | 1 | I select "Block" in the input "Popin layout options" | test/features/samples/sap.m/FacetFilterSimple.feature.spec.js |
| 2402 | 2402 | 1 | I press the button "dataMode to 'Active' Start loading" | test/features/samples/sap.ui.integration/LazyLoading.feature.spec.js |
| 2283 | 2283 | 1 | I press the 1. row | test/features/samples/sap.f/FlexibleColumnLayoutWithOneColumnStart.feature.spec.js |
| 2276 | 2276 | 1 | I select "Block" in the input "Popin layout options" | test/features/samples/sap.m/FacetFilterLight.feature.spec.js |
| 2264 | 2264 | 1 | I press the 1. row | test/features/samples/sap.f/FlexibleColumnLayoutWithOneColumnStart.feature.spec.js |

## after 3: mouse click at the seen point, no URL wait outside Fiori elements, no waiting for fades or settled partial matches (2026-12-10, d6cd218 + uncommitted changes)

Raw times: [step-times/2026-12-10-after-3.jsonl](step-times/2026-12-10-after-3.jsonl). Milliseconds. "own" is what the step time limit counts
(page loads and UI5 busy left out), "raw" the whole step.

| | steps | mean | sd | median | p90 | p99 | max |
|---|--:|--:|--:|--:|--:|--:|--:|
| own | 6399 | 92 | 205 | 41 | 231 | 830 | 3108 |
| raw | 6399 | 492 | 836 | 86 | 1966 | 3103 | 7966 |
| own, per part | 6399 | 91 | 200 | 41 | 231 | 814 | 2376 |

Per kind of step (own), most total time first:

| | steps | mean | sd | median | p90 | p99 | max |
|---|--:|--:|--:|--:|--:|--:|--:|
| I press the button "…" | 273 | 244 | 190 | 185 | 491 | 981 | 1319 |
| I press the n. row | 215 | 261 | 313 | 179 | 419 | 1906 | 2376 |
| I select "…" in the input "…" | 54 | 938 | 337 | 808 | 1532 | 1835 | 1835 |
| I should see the row "…" | 230 | 194 | 164 | 132 | 476 | 722 | 949 |
| I press "…" key | 177 | 165 | 103 | 120 | 298 | 508 | 532 |
| I press the button "…" at the "…" | 105 | 270 | 280 | 204 | 452 | 1829 | 2140 |
| I should see the button "…" | 537 | 49 | 39 | 34 | 89 | 177 | 487 |
| I write "…" into the input "…" | 96 | 263 | 160 | 210 | 496 | 903 | 903 |
| I select "…" in the n. combobox | 32 | 789 | 132 | 800 | 926 | 1070 | 1070 |
| I should see the title "…" | 283 | 69 | 36 | 63 | 108 | 197 | 252 |
| I press the n. button | 62 | 284 | 201 | 226 | 560 | 996 | 996 |
| I should see the button "…" at the "…" | 244 | 66 | 54 | 47 | 124 | 289 | 411 |
| I should see the input "…" | 215 | 68 | 60 | 52 | 134 | 319 | 403 |
| I press the tab "…" | 58 | 220 | 146 | 192 | 474 | 649 | 649 |
| the value of the input "…" is "…" | 130 | 96 | 85 | 68 | 165 | 467 | 504 |
| I press the link "…" | 42 | 251 | 161 | 202 | 422 | 712 | 712 |
| I expect that the n. row is "…" | 70 | 122 | 85 | 96 | 203 | 526 | 526 |
| I should see the title "…" at the "…" | 105 | 79 | 48 | 69 | 126 | 285 | 297 |
| I should not see a dialog | 67 | 118 | 54 | 100 | 202 | 341 | 341 |
| I press the checkbox "…" | 28 | 264 | 185 | 170 | 584 | 632 | 632 |
| I should see the tab "…" | 120 | 56 | 37 | 41 | 125 | 166 | 174 |
| I write "…" into the n. textbox | 27 | 233 | 126 | 191 | 422 | 625 | 625 |
| I should not see a popover | 64 | 96 | 27 | 90 | 134 | 198 | 198 |
| I expect that the tab "…" is "…" | 60 | 97 | 49 | 83 | 172 | 280 | 280 |
| I press the slider "…" | 34 | 149 | 84 | 112 | 278 | 423 | 423 |
| I press the link "…" at the "…" | 25 | 160 | 46 | 149 | 216 | 248 | 248 |
| I should see a dialog | 67 | 55 | 90 | 25 | 103 | 599 | 599 |
| I select "…" in "…" at the "…" | 5 | 728 | 49 | 731 | 805 | 805 | 805 |
| I expect that the checkbox "…" is "…" | 31 | 117 | 88 | 77 | 236 | 363 | 363 |
| I write "…" into the input "…" at the "…" | 12 | 292 | 138 | 258 | 491 | 567 | 567 |
| I should see a popover | 64 | 54 | 94 | 19 | 189 | 605 | 605 |
| I should see the columns | 2 | 1665 | 1444 | 3108 | 3108 | 3108 | 3108 |
| I should see the link "…" | 66 | 48 | 29 | 39 | 80 | 204 | 204 |
| I press the switch "…" | 15 | 172 | 117 | 99 | 332 | 447 | 447 |
| I add the product "…" in the category "…" | 2 | 1274 | 48 | 1321 | 1321 | 1321 | 1321 |
| I should see the slider "…" | 36 | 67 | 43 | 59 | 132 | 214 | 214 |
| I press the n. checkbox | 14 | 170 | 56 | 164 | 209 | 325 | 325 |
| I press the n. switch | 12 | 185 | 94 | 173 | 288 | 432 | 432 |
| I should see the checkbox "…" | 32 | 67 | 41 | 57 | 129 | 153 | 153 |
| I press "…" at the "…" | 6 | 354 | 266 | 380 | 708 | 708 | 708 |
| I should see the link "…" at the "…" | 25 | 77 | 45 | 70 | 134 | 198 | 198 |
| I press the radio "…" | 11 | 161 | 84 | 139 | 202 | 405 | 405 |
| no errors occurred | 1126 | 2 | 1 | 1 | 3 | 7 | 13 |
| the value of the n. textbox is "…" | 26 | 66 | 44 | 46 | 115 | 226 | 226 |
| I expect that the switch "…" is "…" | 16 | 92 | 63 | 61 | 201 | 243 | 243 |
| I should see the rows | 1 | 1238 | 0 | 1238 | 1238 | 1238 | 1238 |
| I should see the input "…" at the "…" | 16 | 76 | 36 | 79 | 147 | 153 | 153 |
| I expect that the button "…" is "…" | 16 | 75 | 31 | 72 | 142 | 145 | 145 |
| I write "…" into "…" | 6 | 194 | 23 | 205 | 220 | 220 | 220 |
| I press the slider "…" at the "…" | 6 | 191 | 58 | 190 | 311 | 311 | 311 |
| I expect that the radio "…" is "…" | 12 | 90 | 61 | 73 | 94 | 287 | 287 |
| the value of the n. combobox is "…" | 20 | 54 | 20 | 55 | 74 | 112 | 112 |
| I press the tab "…" at the "…" | 5 | 207 | 76 | 220 | 332 | 332 | 332 |
| I should see rows | 4 | 240 | 212 | 212 | 594 | 594 | 594 |
| I go back | 1 | 945 | 0 | 945 | 945 | 945 | 945 |
| I expect that the n. checkbox is "…" | 14 | 66 | 32 | 56 | 125 | 154 | 154 |
| I press the n. slider | 5 | 185 | 40 | 181 | 231 | 231 | 231 |
| the value of the input "…" at the "…" is "…" | 11 | 83 | 52 | 65 | 96 | 239 | 239 |
| I expect that the n. switch is "…" | 12 | 74 | 25 | 82 | 103 | 107 | 107 |
| I select "…" in "…" | 1 | 856 | 0 | 856 | 856 | 856 | 856 |
| I press the n. tab | 4 | 199 | 114 | 144 | 395 | 395 | 395 |
| the value of "…" is "…" | 10 | 77 | 40 | 74 | 169 | 169 | 169 |
| I should see the text "…" at the "…" | 5 | 150 | 108 | 186 | 286 | 286 | 286 |
| I should see the radio "…" | 12 | 60 | 43 | 34 | 130 | 142 | 142 |
| I press the searchbox "…" | 2 | 352 | 67 | 419 | 419 | 419 | 419 |
| I expect that the button "…" at the "…" is "…" | 9 | 76 | 20 | 81 | 119 | 119 | 119 |
| I should see the switch "…" | 14 | 45 | 20 | 45 | 79 | 86 | 86 |
| I should see the row "…" at the "…" | 1 | 621 | 0 | 621 | 621 | 621 | 621 |
| I open the toolbar overflow if present | 1 | 586 | 0 | 586 | 586 | 586 | 586 |
| I write "…" into "…" at the "…" | 3 | 186 | 29 | 177 | 225 | 225 | 225 |
| I should see the text "…" in the n. row | 3 | 184 | 64 | 190 | 260 | 260 | 260 |
| I press the option "…" | 1 | 519 | 0 | 519 | 519 | 519 | 519 |
| I write "…" | 3 | 157 | 152 | 55 | 372 | 372 | 372 |
| I should see the tab "…" at the "…" | 10 | 46 | 16 | 46 | 74 | 74 | 74 |
| I write "…" into the n. input | 3 | 155 | 32 | 150 | 196 | 196 | 196 |
| I expect that the tab "…" at the "…" is "…" | 5 | 91 | 41 | 79 | 170 | 170 | 170 |
| I press the checkbox "…" in the row "…" | 1 | 375 | 0 | 375 | 375 | 375 | 375 |
| the value of "…" at the "…" is "…" | 5 | 63 | 5 | 64 | 67 | 67 | 67 |
| I press the n. radio | 1 | 299 | 0 | 299 | 299 | 299 | 299 |
| I press the checkbox "…" in the n. row | 1 | 287 | 0 | 287 | 287 | 287 | 287 |
| I expect that the input "…" is "…" | 4 | 70 | 21 | 77 | 95 | 95 | 95 |
| I remember the value of "…" as "…" | 3 | 84 | 45 | 55 | 147 | 147 | 147 |
| I should see the slider "…" at the "…" | 6 | 41 | 12 | 44 | 56 | 56 | 56 |
| I expect that the n. radio is "…" | 1 | 223 | 0 | 223 | 223 | 223 | 223 |
| I use a "…" | 3 | 74 | 77 | 27 | 182 | 182 | 182 |
| I should see the text "…" | 5 | 43 | 17 | 47 | 63 | 63 | 63 |
| I expect that "…" is "…" | 3 | 68 | 35 | 44 | 118 | 118 | 118 |
| I write "…" into the n. searchbox | 1 | 156 | 0 | 156 | 156 | 156 | 156 |
| the value of the n. input is "…" | 4 | 35 | 3 | 37 | 39 | 39 | 39 |
| I press the n. button at the "…" | 1 | 127 | 0 | 127 | 127 | 127 | 127 |
| I remember the value of the n. text in the n. row as "…" | 1 | 123 | 0 | 123 | 123 | 123 | 123 |
| I press the textbox "…" | 1 | 122 | 0 | 122 | 122 | 122 | 122 |
| I should see n items | 1 | 121 | 0 | 121 | 121 | 121 | 121 |
| I hover over the button "…" | 1 | 120 | 0 | 120 | 120 | 120 | 120 |
| I expect that the slider "…" is "…" | 2 | 60 | 11 | 70 | 70 | 70 | 70 |
| I press the n. item at the "…" | 1 | 111 | 0 | 111 | 111 | 111 | 111 |
| I press the n. combobox | 1 | 107 | 0 | 107 | 107 | 107 | 107 |
| I should not see the button "…" at the "…" | 1 | 95 | 0 | 95 | 95 | 95 | 95 |
| I should not see the button "…" | 1 | 87 | 0 | 87 | 87 | 87 | 87 |
| I should see a text at the "…" | 2 | 31 | 6 | 36 | 36 | 36 | 36 |
| I remember the ID of "…" as "…" | 1 | 45 | 0 | 45 | 45 | 45 | 45 |
| I should see n rows | 1 | 43 | 0 | 43 | 43 | 43 | 43 |
| I expect that the n. tab is "…" | 1 | 37 | 0 | 37 | 37 | 37 | 37 |
| I should see an option | 1 | 35 | 0 | 35 | 35 | 35 | 35 |
| the value of the n. searchbox is "…" | 1 | 32 | 0 | 32 | 32 | 32 | 32 |
| I look at the "…" | 1 | 12 | 0 | 12 | 12 | 12 | 12 |
| the URL should contain "…" | 4 | 2 | 0 | 2 | 3 | 3 | 3 |
| I am logged in as "…" | 1 | 8 | 0 | 8 | 8 | 8 | 8 |
| I open the site "…" with the parameters: "…" | 1 | 1 | 0 | 1 | 1 | 1 | 1 |
| I look at the whole page | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| I navigate to the site "…" | 3 | -165 | 263 | 21 | 21 | 21 | 21 |
| I open the site "…" | 1195 | -12 | 245 | 0 | 0 | 1 | 3 |

Slowest steps (own):

| own | raw | parts | step | feature |
|--:|--:|--:|---|---|
| 3108 | 3108 | 3 | I should see the columns | test/features/steps/tables.feature.spec.js |
| 2376 | 2376 | 1 | I press the 1. row | test/features/samples/sap.ui.table/OData2.feature.spec.js |
| 2168 | 2168 | 1 | I press the 1. row | test/features/samples/sap.f/FlexibleColumnLayoutWithFullscreenPage.feature.spec.js |
| 2140 | 2140 | 1 | I press the button "Use Title on the Left" at the "page header" | test/features/samples/sap.uxap/ObjectPageSubSectionSized.feature.spec.js |
| 1906 | 1906 | 1 | I press the 1. row | test/features/samples/sap.f/FlexibleColumnLayoutWithFullscreenPage.feature.spec.js |
| 1835 | 1835 | 1 | I select "None" in the input "Hide columns with importance" | test/features/samples/sap.m/TableAutoPopin.feature.spec.js |
| 1829 | 1829 | 1 | I press the button "Use Title on the Left" at the "page header" | test/features/samples/sap.uxap/ObjectPageSubSectionSized.feature.spec.js |
| 1810 | 1810 | 1 | I select "None" in the input "Hide columns with importance" | test/features/samples/sap.m/TableAutoPopin.feature.spec.js |
| 1793 | 1793 | 1 | I press the 1. row | test/features/samples/sap.ui.table/OData2.feature.spec.js |
| 1640 | 1640 | 1 | I select "Block" in the input "Popin layout options" | test/features/samples/sap.m/FacetFilterLight.feature.spec.js |
| 1608 | 1608 | 1 | I select "Block" in the input "Popin layout options" | test/features/samples/sap.uxap/ObjectPageSubSectionHiddenTitle.feature.spec.js |
| 1581 | 1581 | 1 | I select "Block" in the input "Popin layout options" | test/features/samples/sap.uxap/ObjectPageSubSectionHiddenTitle.feature.spec.js |
| 1561 | 1561 | 1 | I press the 1. row | test/features/samples/sap.f/FlexibleColumnLayoutWithOneColumnStart.feature.spec.js |
| 1532 | 1532 | 1 | I select "Block" in the input "Popin layout options" | test/features/samples/sap.m/Table.feature.spec.js |
| 1508 | 1508 | 1 | I select "Block" in the input "Popin layout options" | test/features/samples/sap.m/FacetFilterLight.feature.spec.js |

## after 4 (2026-12-10, 4bba033 + uncommitted changes)

Raw times: [step-times/2026-12-10-after-4.jsonl](step-times/2026-12-10-after-4.jsonl). Milliseconds. "own" is what the step time limit counts
(page loads and UI5 busy left out), "raw" the whole step.

| | steps | mean | sd | median | p90 | p99 | max |
|---|--:|--:|--:|--:|--:|--:|--:|
| own | 6383 | 88 | 203 | 39 | 232 | 749 | 5969 |
| raw | 6383 | 481 | 831 | 82 | 1946 | 2896 | 10183 |
| own, per part | 6383 | 87 | 199 | 39 | 232 | 735 | 5969 |

Per kind of step (own), most total time first:

| | steps | mean | sd | median | p90 | p99 | max |
|---|--:|--:|--:|--:|--:|--:|--:|
| I press the button "…" | 275 | 244 | 210 | 175 | 477 | 1284 | 1563 |
| I press the n. row | 211 | 270 | 433 | 210 | 393 | 1336 | 5969 |
| I should see the row "…" | 228 | 185 | 161 | 120 | 420 | 740 | 943 |
| I select "…" in the input "…" | 50 | 730 | 206 | 697 | 1010 | 1525 | 1525 |
| I write "…" into the input "…" | 97 | 275 | 173 | 213 | 478 | 1109 | 1109 |
| I press "…" key | 176 | 150 | 103 | 102 | 274 | 518 | 526 |
| I should see the button "…" | 537 | 47 | 50 | 32 | 87 | 209 | 845 |
| I select "…" in the n. combobox | 33 | 710 | 125 | 711 | 890 | 1002 | 1002 |
| I press the button "…" at the "…" | 104 | 217 | 226 | 158 | 462 | 649 | 2068 |
| I should see the title "…" | 281 | 68 | 49 | 62 | 114 | 208 | 593 |
| I press the n. button | 62 | 305 | 196 | 243 | 612 | 971 | 971 |
| I should see the button "…" at the "…" | 242 | 57 | 44 | 43 | 97 | 252 | 391 |
| I should see the input "…" | 215 | 63 | 57 | 46 | 118 | 311 | 384 |
| I press the tab "…" | 58 | 233 | 133 | 232 | 453 | 564 | 564 |
| the value of the input "…" is "…" | 132 | 93 | 98 | 67 | 144 | 377 | 915 |
| I press the link "…" | 43 | 251 | 193 | 202 | 532 | 1070 | 1070 |
| I expect that the n. row is "…" | 70 | 128 | 75 | 92 | 233 | 417 | 417 |
| I should see the title "…" at the "…" | 103 | 77 | 41 | 68 | 129 | 195 | 250 |
| I should not see a dialog | 67 | 114 | 54 | 96 | 159 | 374 | 374 |
| I write "…" into the n. textbox | 27 | 268 | 121 | 237 | 409 | 767 | 767 |
| I press the checkbox "…" | 28 | 249 | 150 | 177 | 496 | 567 | 567 |
| I should see the tab "…" | 118 | 52 | 36 | 42 | 123 | 167 | 186 |
| I should not see a popover | 63 | 92 | 23 | 85 | 121 | 173 | 173 |
| I expect that the tab "…" is "…" | 60 | 88 | 49 | 72 | 156 | 273 | 273 |
| I should see a dialog | 67 | 71 | 145 | 27 | 213 | 970 | 970 |
| I press the slider "…" | 34 | 126 | 59 | 117 | 185 | 324 | 324 |
| I should see a popover | 64 | 66 | 160 | 17 | 161 | 1134 | 1134 |
| I press the link "…" at the "…" | 25 | 162 | 58 | 162 | 251 | 290 | 290 |
| I expect that the checkbox "…" is "…" | 31 | 126 | 101 | 90 | 213 | 485 | 485 |
| I select "…" in "…" at the "…" | 5 | 672 | 29 | 675 | 711 | 711 | 711 |
| I write "…" into the input "…" at the "…" | 12 | 264 | 86 | 311 | 329 | 428 | 428 |
| I should see the columns | 2 | 1569 | 1360 | 2929 | 2929 | 2929 | 2929 |
| I should see the link "…" | 66 | 43 | 24 | 36 | 73 | 125 | 125 |
| I press the switch "…" | 15 | 179 | 109 | 111 | 349 | 392 | 392 |
| I press the n. switch | 12 | 217 | 109 | 184 | 391 | 502 | 502 |
| I press the n. checkbox | 14 | 176 | 45 | 163 | 263 | 265 | 265 |
| I add the product "…" in the category "…" | 2 | 1199 | 94 | 1292 | 1292 | 1292 | 1292 |
| I press the radio "…" | 11 | 216 | 143 | 188 | 272 | 636 | 636 |
| I press "…" at the "…" | 6 | 371 | 247 | 381 | 704 | 704 | 704 |
| I should see the slider "…" | 36 | 60 | 48 | 62 | 97 | 291 | 291 |
| I should see the checkbox "…" | 31 | 64 | 45 | 53 | 130 | 189 | 189 |
| I should see the link "…" at the "…" | 25 | 79 | 43 | 70 | 142 | 174 | 174 |
| no errors occurred | 1129 | 1 | 1 | 1 | 2 | 6 | 9 |
| the value of the n. textbox is "…" | 26 | 61 | 43 | 48 | 110 | 250 | 250 |
| I expect that the switch "…" is "…" | 16 | 89 | 55 | 64 | 183 | 207 | 207 |
| I write "…" into "…" | 6 | 223 | 38 | 219 | 269 | 269 | 269 |
| I press the tab "…" at the "…" | 5 | 266 | 115 | 219 | 491 | 491 | 491 |
| the value of the n. combobox is "…" | 20 | 64 | 29 | 53 | 119 | 123 | 123 |
| I should see the rows | 1 | 1242 | 0 | 1242 | 1242 | 1242 | 1242 |
| I should see the input "…" at the "…" | 16 | 74 | 37 | 66 | 144 | 146 | 146 |
| I expect that the button "…" is "…" | 16 | 74 | 35 | 63 | 116 | 189 | 189 |
| I press the n. tab | 4 | 241 | 90 | 272 | 372 | 372 | 372 |
| I expect that the radio "…" is "…" | 12 | 78 | 42 | 66 | 132 | 194 | 194 |
| I should see rows | 4 | 234 | 227 | 154 | 623 | 623 | 623 |
| I expect that the n. checkbox is "…" | 14 | 66 | 35 | 56 | 137 | 158 | 158 |
| I press the slider "…" at the "…" | 6 | 145 | 65 | 178 | 226 | 226 | 226 |
| I select "…" in "…" | 1 | 821 | 0 | 821 | 821 | 821 | 821 |
| the value of the input "…" at the "…" is "…" | 11 | 74 | 18 | 74 | 94 | 115 | 115 |
| I press the n. slider | 5 | 155 | 38 | 146 | 217 | 217 | 217 |
| I should see the row "…" at the "…" | 1 | 760 | 0 | 760 | 760 | 760 | 760 |
| I go back | 1 | 754 | 0 | 754 | 754 | 754 | 754 |
| the value of "…" is "…" | 10 | 74 | 36 | 58 | 158 | 158 | 158 |
| I should see the tab "…" at the "…" | 10 | 73 | 91 | 57 | 341 | 341 | 341 |
| I should see the switch "…" | 14 | 52 | 31 | 46 | 74 | 148 | 148 |
| I should see the text "…" in the n. row | 3 | 234 | 30 | 234 | 271 | 271 | 271 |
| I press the searchbox "…" | 2 | 348 | 79 | 426 | 426 | 426 | 426 |
| I expect that the n. switch is "…" | 12 | 57 | 28 | 44 | 91 | 133 | 133 |
| I open the toolbar overflow if present | 1 | 664 | 0 | 664 | 664 | 664 | 664 |
| I should see the radio "…" | 12 | 54 | 34 | 41 | 106 | 115 | 115 |
| I write "…" into "…" at the "…" | 3 | 213 | 17 | 211 | 235 | 235 | 235 |
| I expect that the button "…" at the "…" is "…" | 9 | 70 | 20 | 64 | 119 | 119 | 119 |
| I press the option "…" | 1 | 553 | 0 | 553 | 553 | 553 | 553 |
| I should see the text "…" at the "…" | 5 | 103 | 84 | 38 | 211 | 211 | 211 |
| I write "…" into the n. input | 3 | 156 | 41 | 130 | 214 | 214 | 214 |
| I write "…" | 3 | 126 | 78 | 92 | 233 | 233 | 233 |
| I expect that the tab "…" at the "…" is "…" | 5 | 75 | 12 | 67 | 93 | 93 | 93 |
| I press the checkbox "…" in the row "…" | 1 | 358 | 0 | 358 | 358 | 358 | 358 |
| I press the checkbox "…" in the n. row | 1 | 345 | 0 | 345 | 345 | 345 | 345 |
| I expect that the input "…" is "…" | 4 | 85 | 27 | 72 | 131 | 131 | 131 |
| the value of "…" at the "…" is "…" | 5 | 66 | 7 | 65 | 76 | 76 | 76 |
| I use a "…" | 3 | 107 | 123 | 24 | 281 | 281 | 281 |
| I press the n. radio | 1 | 305 | 0 | 305 | 305 | 305 | 305 |
| I expect that "…" is "…" | 3 | 65 | 30 | 48 | 107 | 107 | 107 |
| I expect that the n. radio is "…" | 1 | 192 | 0 | 192 | 192 | 192 | 192 |
| I remember the value of "…" as "…" | 3 | 62 | 34 | 39 | 111 | 111 | 111 |
| I should see the text "…" | 5 | 37 | 16 | 41 | 55 | 55 | 55 |
| I write "…" into the n. searchbox | 1 | 179 | 0 | 179 | 179 | 179 | 179 |
| I should see the slider "…" at the "…" | 6 | 29 | 8 | 33 | 41 | 41 | 41 |
| the value of the n. input is "…" | 4 | 42 | 9 | 41 | 56 | 56 | 56 |
| I press the n. button at the "…" | 1 | 154 | 0 | 154 | 154 | 154 | 154 |
| I should see n items | 1 | 147 | 0 | 147 | 147 | 147 | 147 |
| I press the textbox "…" | 1 | 145 | 0 | 145 | 145 | 145 | 145 |
| I hover over the button "…" | 1 | 141 | 0 | 141 | 141 | 141 | 141 |
| I press the n. item at the "…" | 1 | 139 | 0 | 139 | 139 | 139 | 139 |
| I press the n. combobox | 1 | 124 | 0 | 124 | 124 | 124 | 124 |
| I remember the value of the n. text in the n. row as "…" | 1 | 120 | 0 | 120 | 120 | 120 | 120 |
| I expect that the slider "…" is "…" | 2 | 48 | 1 | 49 | 49 | 49 | 49 |
| I should not see the button "…" at the "…" | 1 | 88 | 0 | 88 | 88 | 88 | 88 |
| I should not see the button "…" | 1 | 80 | 0 | 80 | 80 | 80 | 80 |
| I remember the ID of "…" as "…" | 1 | 50 | 0 | 50 | 50 | 50 | 50 |
| the value of the n. searchbox is "…" | 1 | 46 | 0 | 46 | 46 | 46 | 46 |
| I should see an option | 1 | 42 | 0 | 42 | 42 | 42 | 42 |
| I should see a text at the "…" | 2 | 19 | 1 | 19 | 19 | 19 | 19 |
| I should see n rows | 1 | 36 | 0 | 36 | 36 | 36 | 36 |
| I expect that the n. tab is "…" | 1 | 29 | 0 | 29 | 29 | 29 | 29 |
| I am logged in as "…" | 1 | 16 | 0 | 16 | 16 | 16 | 16 |
| the URL should contain "…" | 4 | 4 | 2 | 5 | 6 | 6 | 6 |
| I look at the "…" | 1 | 10 | 0 | 10 | 10 | 10 | 10 |
| I look at the whole page | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| I open the site "…" with the parameters: "…" | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| I navigate to the site "…" | 3 | -148 | 264 | 32 | 44 | 44 | 44 |
| I open the site "…" | 1191 | -13 | 247 | 0 | 0 | 1 | 2 |

Slowest steps (own):

| own | raw | parts | step | feature |
|--:|--:|--:|---|---|
| 5969 | 5969 | 1 | I press the 1. row | test/features/samples/sap.ui.table/OData2.feature.spec.js |
| 2929 | 2929 | 3 | I should see the columns | test/features/steps/tables.feature.spec.js |
| 2068 | 2068 | 1 | I press the button "Use Title on the Left" at the "page header" | test/features/samples/sap.uxap/ObjectPageSubSectionSized.feature.spec.js |
| 1677 | 1677 | 1 | I press the 1. row | test/features/samples/sap.f/FlexibleColumnLayoutWithFullscreenPage.feature.spec.js |
| 1563 | 1563 | 1 | I press the button "Loading time Start loading" | test/features/samples/sap.ui.integration/CardsLoading.feature.spec.js |
| 1525 | 1525 | 1 | I select "None" in the input "Hide columns with importance" | test/features/samples/sap.m/TableAutoPopin.feature.spec.js |
| 1508 | 1508 | 1 | I press the button "Loading time Start loading" | test/features/samples/sap.ui.integration/CardsLoading.feature.spec.js |
| 1358 | 1358 | 1 | I select "Block" in the input "Popin layout options" | test/features/samples/sap.uxap/ObjectPageSubSectionHiddenTitle.feature.spec.js |
| 1336 | 1336 | 1 | I press the 1. row | test/features/samples/sap.f/FlexibleColumnLayoutWithOneColumnStart.feature.spec.js |
| 1328 | 1328 | 1 | I press the 1. row | test/features/samples/sap.f/ShellBarWithFlexibleColumnLayout.feature.spec.js |
| 1292 | 1292 | 4 | I add the product "Tablet" in the category "Tablets" | test/features/steps/macros.feature.spec.js |
| 1284 | 1284 | 1 | I press the button "dataMode to 'Active' Start loading" | test/features/samples/sap.ui.integration/LazyLoading.feature.spec.js |
| 1242 | 1242 | 2 | I should see the rows | test/features/steps/tables.feature.spec.js |
| 1134 | 1134 | 1 | I should see a popover | test/features/samples/sap.m/PopoverNavCon.feature.spec.js |
| 1109 | 1109 | 1 | I write "Test" into the input "Name on card" | test/features/samples/sap.ui.layout/BlockLayoutDefault.feature.spec.js |


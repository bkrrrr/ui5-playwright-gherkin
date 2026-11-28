// The repo's macro steps (defineUi5BddConfig({ macros })), registered with playwright-bdd.
import { When } from "../registry.js";
import { defineMacros } from "../macros.js";

if (process.env.UI5_MACROS) defineMacros({ When }, process.env.UI5_MACROS);

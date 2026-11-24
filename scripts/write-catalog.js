#!/usr/bin/env node
// Writes the step catalog (src/catalog.js) to steps.json, for testers and AI assistants.
import { writeFile } from "node:fs/promises";
import { catalog } from "../src/catalog.js";

const data = catalog();
await writeFile(new URL("../steps.json", import.meta.url), JSON.stringify(data, null, "\t") + "\n");
console.log(`steps.json: ${data.verbs.length} verbs, ${data.targets.length} targets, ${data.locations.length} locations, ${data.fixed.length} fixed steps, ${data.expressions.length} step expressions`);

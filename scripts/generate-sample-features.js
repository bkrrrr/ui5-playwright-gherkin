#!/usr/bin/env node
// Generates one smoke feature per OpenUI5 demo kit sample: test/features/samples/<library>/<Sample>.feature
//
// Each sample is opened, what it shows becomes steps (titles, buttons per page area, links, tabs,
// inputs, rows, disabled controls), and up to three interactions are tried with the package's
// real steps; their outcome is written too. See scripts/generator/ for the parts.
//
//   node scripts/generate-sample-features.js                          all samples (test/samples.json)
//   node scripts/generate-sample-features.js Button sap.f/DynamicPageFreeStyle
//
// Environment: WORKERS (parallel browsers, default: CPUs), UI5_VERSION, SNAPSHOT_DIR (keep snapshots).

import { cpus } from "node:os";
import { fileURLToPath } from "node:url";
import { Generator } from "./generator/Generator.js";
import { SampleHost } from "./generator/SampleHost.js";
import { SampleList } from "./generator/SampleList.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const list = new SampleList(`${root}test/samples.json`, process.env.UI5_VERSION || "1.154.0");
const host = new SampleHost(root, 8799);

const only = process.argv.slice(2).map((name) => (name.includes("/") ? name : `sap.m/${name}`));
const samples = only.length ? only : await list.names();

const generator = new Generator({
	host,
	outDir: `${root}test/features/samples/`,
	workers: Number(process.env.WORKERS || cpus().length),
	snapshotDir: process.env.SNAPSHOT_DIR
});
await host.start();
try {
	await generator.run(samples);
} finally {
	host.stop();
}

const { written, skipped, sampleErrors, notLoading } = generator;
await list.record({ processed: samples, partial: only.length > 0, skipped, sampleErrors, notLoading });
console.log(`${written.length} features written to test/features/samples/`);
console.log(`skipped (nothing to interact with): ${skipped.join(", ") || "none"}`);
console.log(`interactions left out: ${JSON.stringify(sampleErrors, null, 1)}`);
if (Object.keys(notLoading).length) {
	console.log(`not loading:\n  ${Object.entries(notLoading).map(([name, why]) => `${name}: ${why}`).join("\n  ")}`);
}

// Step time statistics of a run with UI5_STEP_TIMES=1:
//   node scripts/step-times.js "<label>"
// Copies the raw times to docs/step-times/<date>-<label>.jsonl and adds a section to
// docs/step-times.md: all steps, then per kind of step (quoted texts and numbers left out).
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";

const label = process.argv[2] || "run";
const files = readdirSync("test-results").filter((f) => /^step-times-.*\.jsonl$/.test(f));
const lines = files.flatMap((f) => readFileSync(`test-results/${f}`, "utf8").split("\n").filter(Boolean));
if (!lines.length) {
	console.error("No test-results/step-times-*.jsonl: run the tests with UI5_STEP_TIMES=1.");
	process.exit(1);
}
const steps = lines.map((line) => JSON.parse(line));

function stats(values) {
	const sorted = [...values].sort((a, b) => a - b);
	const n = sorted.length;
	const mean = sorted.reduce((s, v) => s + v, 0) / n;
	const sd = Math.sqrt(sorted.reduce((s, v) => s + (v - mean) ** 2, 0) / n);
	const at = (p) => sorted[Math.min(n - 1, Math.floor(p * n))];
	return { n, mean, sd, median: at(0.5), p90: at(0.9), p99: at(0.99), max: sorted[n - 1] };
}
const row = (name, s) => `| ${name} | ${s.n} | ${Math.round(s.mean)} | ${Math.round(s.sd)} | ${s.median} | ${s.p90} | ${s.p99} | ${s.max} |`;
const head = "| | steps | mean | sd | median | p90 | p99 | max |\n|---|--:|--:|--:|--:|--:|--:|--:|";
const kind = (title) => title.replace(/"[^"]*"/g, "\"…\"").replace(/\b\d+\b/g, "n").replace(/^(Given|When|Then|And|But) /, "");

const commit = execSync("git rev-parse --short HEAD").toString().trim();
const dirty = execSync("git status --porcelain --untracked-files=no").toString().trim() ? " + uncommitted changes" : "";
const date = new Date().toISOString().slice(0, 10);
const slug = `${date}-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;

const byKind = new Map();
for (const step of steps) {
	const k = kind(step.step);
	byKind.set(k, [...(byKind.get(k) ?? []), step]);
}
const kinds = [...byKind].map(([k, list]) => [k, stats(list.map((s) => s.own))])
	.sort((a, b) => b[1].mean * b[1].n - a[1].mean * a[1].n);
const slowest = [...steps].sort((a, b) => b.own - a.own).slice(0, 15);

const section = [
	`## ${label} (${date}, ${commit}${dirty})`,
	"",
	`Raw times: [step-times/${slug}.jsonl](step-times/${slug}.jsonl). Milliseconds. "own" is what the step time limit counts`,
	"(page loads and UI5 busy left out), \"raw\" the whole step.",
	"",
	head,
	row("own", stats(steps.map((s) => s.own))),
	row("raw", stats(steps.map((s) => s.raw))),
	row("own, per part", stats(steps.map((s) => Math.round(s.own / Math.max(1, s.parts))))),
	"",
	"Per kind of step (own), most total time first:",
	"",
	head,
	...kinds.map(([k, s]) => row(k.replace(/\|/g, "\\|"), s)),
	"",
	"Slowest steps (own):",
	"",
	"| own | raw | parts | step | feature |\n|--:|--:|--:|---|---|",
	...slowest.map((s) => `| ${s.own} | ${s.raw} | ${s.parts} | ${s.step.replace(/\|/g, "\\|")} | ${s.file} |`),
	""
].join("\n");

mkdirSync("docs/step-times", { recursive: true });
writeFileSync(`docs/step-times/${slug}.jsonl`, lines.join("\n") + "\n");
if (!existsSync("docs/step-times.md")) {
	writeFileSync("docs/step-times.md", "# Step times\n\nRuns of the repository's tests with `UI5_STEP_TIMES=1`, newest last " +
		"(`node scripts/step-times.js \"<label>\"`). Runs on the oven, a busy machine: compare runs, not absolute numbers.\n\n");
}
appendFileSync("docs/step-times.md", section + "\n");
console.log(section);

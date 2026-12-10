// Recorded OData data as the files of SAP's UI5 tooling mock server (@sap-ux/ui5-middleware-fe-mockserver):
// the service's metadata.xml, and one <EntitySet>.json (an array of rows) per entity set in its
// mockdataPath. Existing files are merged: their rows stay, recorded rows with new keys are added.
// No file system here: the caller reads the existing files and writes the result (Node, a Git host).

import { parseMetadata } from "./metadata.js";

/**
 * @typedef {object} MockFileChanges
 * @property {Record<string, string>} files  path → new content (only files that change)
 * @property {Record<string, { added: number, differ: number, total: number }>} sets  per entity set:
 *   rows added, recorded rows whose key was there with other values (kept as they were, or replaced
 *   with `replace`), rows in the file afterwards
 * @property {boolean} metadataDiffers  the service's $metadata is not the metadata.xml there (kept, unless `replace`)
 * @property {string[]} kept  action files that exist already: never overwritten (they may be hand-written)
 */

const KEY = (keys, row) => JSON.stringify(keys.map((k) => row[k]));
const text = (rows) => `${JSON.stringify(rows, null, 4)}\n`;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const join = (...parts) => parts.filter(Boolean).join("/").replace(/\/{2,}/g, "/");

/**
 * @param {import("./collect.js").RecordedService} service
 * @param {object} where
 * @param {string} where.metadataPath  e.g. "webapp/localService/mainService/metadata.xml"
 * @param {string} where.dataPath  the mockdataPath, e.g. "webapp/localService/mainService/data"
 * @param {(path: string) => string | null | undefined} [where.read]  an existing file's content
 * @param {boolean} [where.replace]  recorded rows replace rows of the same key; metadata.xml is replaced
 * @param {boolean} [where.esm]  action files as ES modules (the app's package.json says "type": "module")
 * @returns {MockFileChanges}
 */
export function mockFiles(service, { metadataPath, dataPath, read = () => null, replace = false, esm = false }) {
	const files = {};
	const sets = {};
	const meta = service.metadata ? parseMetadata(service.metadata) : null;

	const oldMetadata = read(metadataPath);
	const metadataDiffers = !!service.metadata && oldMetadata != null
		&& oldMetadata.trim() !== service.metadata.trim();
	const writeMetadata = oldMetadata == null || (replace && metadataDiffers);
	if (service.metadata && writeMetadata) files[metadataPath] = service.metadata;
	const folder = metadataPath.split("/").slice(0, -1).join("/");
	for (const [name, content] of Object.entries(service.annotations ?? {})) {
		const path = join(folder, `${name}.xml`);
		const old = read(path);
		if (old == null || (replace && old.trim() !== content.trim())) files[path] = content;
	}

	for (const [set, recorded] of Object.entries(service.sets)) {
		const keys = meta?.sets[set]?.keys ?? [];
		const path = join(dataPath, `${set}.json`);
		let existing;
		try {
			existing = JSON.parse(read(path) ?? "[]");
		} catch {
			existing = [];
		}
		if (!Array.isArray(existing)) existing = [];
		const byKey = new Map(existing.map((row) => [KEY(keys, row), row]));
		let added = 0, differ = 0;
		for (const row of recorded) {
			const key = KEY(keys, row);
			const old = byKey.get(key);
			if (!old) {
				byKey.set(key, row);
				added++;
			} else if (!same({ ...old, ...row }, old)) {
				differ++;
				if (replace) byKey.set(key, { ...old, ...row });
			}
		}
		const rows = [...byKey.values()];
		const next = text(rows);
		if ((added || (replace && differ)) || read(path) == null) files[path] = next;
		sets[set] = { added, differ, total: rows.length };
	}

	// what the actions did, for the mock server: <set>.js (bound) or EntityContainer.js
	const kept = [];
	const byFile = new Map();
	for (const action of service.actions ?? []) {
		if (!Object.keys(action.effects).length) continue;
		const path = join(dataPath, `${action.bound ? action.set : "EntityContainer"}.js`);
		(byFile.get(path) ?? byFile.set(path, []).get(path)).push(action);
	}
	for (const [path, list] of byFile) {
		if (read(path) != null) kept.push(path);
		else files[path] = actionsFile(list, esm);
	}
	return { files, sets, metadataDiffers, kept };
}

/** A mock server file whose executeAction does what the recorded actions did: set their fields. */
function actionsFile(actions, esm) {
	const table = Object.fromEntries(actions.map((a) =>
		[a.name, { set: a.set, keys: a.keys, returns: !!a.returns, effects: a.effects }]));
	return `// What these actions did while they were recorded (ui5-playwright-gherkin): each sets the fields below
// on the entity it is called on. For SAP's UI5 tooling mock server (@sap-ux/ui5-middleware-fe-mockserver).
// Edit freely: recording again never overwrites this file.
const ACTIONS = ${JSON.stringify(table, null, "\t").replace(/\n/g, "\n")};

// a V2 function import's parameter from the URL: TravelUUID='A1' → "A1", ID=5 → 5
function fromUrl(odataRequest, name) {
	const raw = odataRequest?.allParams?.get(name);
	if (raw == null) return undefined;
	const quoted = /^(?:guid|datetime|datetimeoffset)?'(.*)'$/s.exec(raw);
	if (quoted) return quoted[1].replace(/''/g, "'");
	return /^-?\\d+(?:\\.\\d+)?$/.test(raw) ? Number(raw) : raw;
}

${esm ? "export default" : "module.exports ="} {
	async executeAction(actionDefinition, actionData, keys, odataRequest) {
		const name = String(actionDefinition.name).split(".").pop();
		const action = ACTIONS[name];
		if (!action) {
			return this.throwError(\`"\${name}" is not mocked\`, 501, { error: { message: \`"\${name}" is not mocked\` } });
		}
		const keyValues = keys && Object.keys(keys).length ? keys
			: Object.fromEntries(action.keys.map((key) => [key, actionData?.[key] ?? fromUrl(odataRequest, key)]));
		const entity = await this.base.getEntityInterface(action.set);
		const found = await entity.fetchEntries(keyValues, odataRequest);
		const current = Array.isArray(found) ? found[0] : found;
		if (!current) {
			return this.throwError(\`No \${action.set} \${JSON.stringify(keyValues)}\`, 404, { error: { message: "Not found" } });
		}
		const updated = { ...current, ...action.effects }; // updateEntry replaces the whole row
		await entity.updateEntry(keyValues, updated, action.effects, odataRequest);
		return action.returns ? updated : undefined;
	}
};
`;
}

/**
 * Where a service's files go by the UI5 tooling defaults, inside the app's webapp folder:
 * the manifest's localUri (its folder), else localService/<dataSource>/; data in "data" beside it.
 * @param {{ dataSource: string | null, localUri: string | null, url: string }} service
 * @param {string} [webapp]  the app's webapp folder, relative to the repo ("webapp")
 */
export function defaultMockPaths(service, webapp = "webapp") {
	const name = service.dataSource ?? service.url.split("/").filter(Boolean).at(-1) ?? "service";
	const metadataPath = service.localUri && !/^\w+:|^\//.test(service.localUri)
		? join(webapp, service.localUri.replace(/^\.\//, ""))
		: join(webapp, "localService", name, "metadata.xml");
	const folder = metadataPath.split("/").slice(0, -1).join("/");
	return { metadataPath, dataPath: join(folder, "data") };
}

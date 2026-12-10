// The OData data an app read while it was recorded, as rows per entity set: what a mock server
// needs to answer the same reads again (the UI5 tooling mock server reads one <EntitySet>.json each).
//
//   const data = new DataCollector();
//   data.manifest(url, manifestJson);          // every app manifest the page loads: its OData services
//   data.exchange({ method, url, status, requestType, body, responseType, response });  // every HTTP exchange
//   data.result();                              // { services: [{ app, dataSource, url, metadata, sets, ... }] }
//
// The rows are the state before the recording changed anything: the first value seen of a field
// wins, and entities that first show up in the answer to a change (a create, an action) are left
// out, since the scenario creates them itself. Fields first seen after an entity was changed are
// kept but reported (`afterChange`): their value may already be the changed one.

import { pairBatch } from "./batch.js";
import { parseMetadata } from "./metadata.js";

/**
 * @typedef {object} RecordedService
 * @property {string | null} app  the app (manifest sap.app.id) that declares the service
 * @property {string | null} dataSource  its dataSource name in the manifest (e.g. "mainService")
 * @property {string | null} localUri  the manifest's settings.localUri (where its metadata.xml belongs)
 * @property {string} url  the service root, absolute, ending in "/"
 * @property {"2.0" | "4.0" | null} version
 * @property {string | null} metadata  the $metadata document as the service sent it
 * @property {Record<string, string>} annotations  annotation dataSource name → document (backend annotation files)
 * @property {Record<string, object[]>} sets  entity set → rows, sorted by key
 * @property {Record<string, string[]>} personal  entity set → fields that hold personal data (from the metadata)
 * @property {{ set: string, key: string, fields: string[] }[]} afterChange
 * @property {RecordedAction[]} actions  what each action did, for a mock server that cannot know it
 *
 * @typedef {object} RecordedAction
 * @property {string} name  the action, function or function import
 * @property {string} set  the entity set it acts on
 * @property {boolean} bound  the mock server calls it in <set>.js (else in EntityContainer.js)
 * @property {string[]} keys  the set's key fields (V2 function imports pass them as parameters)
 * @property {boolean} returns  it answers with the entity (else with nothing)
 * @property {Record<string, unknown>} effects  the fields it set, to the same value each time it was seen
 * @property {number} calls  how often it was called; `seen`: how often its entity was read afterwards
 * @property {number} seen
 */

const SKIP_NAVIGATION = new Set(["DraftAdministrativeData", "SiblingEntity"]);
// the mock server does drafts itself
const DRAFT_ACTIONS = new Set(["draftEdit", "draftActivate", "draftPrepare", "draftDiscard", "draftResume", "draftCopy"]);
const READ = new Set(["GET"]);

/** Splits a resource path into segments; key predicates may contain "/" inside quotes. */
function segments(path) {
	const out = [];
	let current = "", depth = 0, quoted = false;
	for (const ch of path) {
		if (ch === "'") quoted = !quoted;
		if (!quoted && ch === "(") depth++;
		if (!quoted && ch === ")") depth--;
		if (ch === "/" && depth === 0 && !quoted) {
			if (current) out.push(current);
			current = "";
		} else {
			current += ch;
		}
	}
	if (current) out.push(current);
	return out;
}

/** "Travel(TravelUUID='A',IsActiveEntity=true)" → { name: "Travel", key: { TravelUUID: "A", IsActiveEntity: "true" } }
 */
function segment(text) {
	const m = /^([^(]+)(?:\((.*)\))?$/.exec(text);
	if (!m) return { name: text, key: null };
	if (m[2] === undefined) return { name: m[1], key: null };
	const key = {};
	const parts = m[2].match(/(?:[^,']|'(?:[^']|'')*')+/g) ?? [];
	parts.forEach((part, i) => {
		const eq = part.match(/^\s*([\w.]+)\s*=(.*)$/);
		const raw = (eq ? eq[2] : part).trim();
		key[eq ? eq[1] : `#${i}`] = raw.replace(/^(?:guid|datetime|datetimeoffset|time)?'(.*)'$/s, "$1").replace(/''/g, "'");
	});
	return { name: m[1], key };
}

const pad = (n, w = 2) => String(n).padStart(w, "0");
/** V2 "/Date(1765411200000)/" (Edm.DateTime) → "2025-12-11T00:00:00", with an offset (DateTimeOffset) → ISO with Z */
function v2Date(value, type) {
	const m = typeof value === "string" && /^\/Date\((-?\d+)([+-]\d{4})?\)\/$/.exec(value);
	if (!m) return value;
	const d = new Date(Number(m[1]));
	const ms = d.getUTCMilliseconds() ? `.${pad(d.getUTCMilliseconds(), 3)}` : "";
	const iso = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}${ms}`;
	return type === "Edm.DateTimeOffset" || m[2] ? `${iso}Z` : iso;
}

const compareKeys = (a, b) => a.localeCompare(b, "en", { numeric: true });

export class DataCollector {
	constructor() {
		/**
		 * service root → what is known of it and its exchanges, in order
		 * @type {Map<string, { app: string | null, dataSource: string | null, localUri: string | null,
		 *   version: string | null, metadata: string | null, annotations: Record<string, string>,
		 *   annotationUrls: Map<string, string>, exchanges: any[] }>}
		 */
		this.services = new Map();
	}

	/**
	 * An app manifest the page loaded: its OData dataSources become services to record.
	 * @param {string} url  where the manifest came from (dataSource URIs are relative to it)
	 * @param {object} manifest
	 */
	manifest(url, manifest) {
		const sources = manifest?.["sap.app"]?.dataSources ?? {};
		const app = manifest?.["sap.app"]?.id ?? null;
		for (const [name, source] of Object.entries(sources)) {
			if (!source?.uri || (source.type && source.type !== "OData")) continue;
			const root = this.#root(new URL(source.uri, url).href);
			const known = this.services.get(root);
			// the launchpad loads every tile's manifest: the first app that declares a service keeps it
			const service = known ?? this.#add(root, {
				app, dataSource: name, localUri: source.settings?.localUri ?? null,
				version: source.settings?.odataVersion ?? null
			});
			for (const annotation of source.settings?.annotations ?? []) {
				const a = sources[annotation];
				if (a?.uri && a.type === "ODataAnnotation") service.annotationUrls.set(new URL(a.uri, url).href.split("?")[0], annotation);
			}
		}
	}

	/**
	 * A service to record without a manifest (e.g. one the page called directly).
	 * @param {string} url  the service root
	 */
	service(url, { app = null, dataSource = null, localUri = null } = {}) {
		const root = this.#root(url);
		return this.services.get(root) ?? this.#add(root, { app, dataSource, localUri, version: null });
	}

	#root(url) {
		const clean = url.split(/[?#]/)[0];
		return clean.endsWith("/") ? clean : `${clean}/`;
	}

	#add(root, info) {
		const service = { ...info, metadata: null, annotations: {}, annotationUrls: new Map(), exchanges: [] };
		this.services.set(root, service);
		return service;
	}

	/** The service a URL belongs to, and the path after its root. */
	#find(url) {
		const clean = url.split(/[?#]/)[0];
		let best = null;
		for (const root of this.services.keys()) {
			if ((clean + "/").startsWith(root) && (!best || root.length > best.length)) best = root;
		}
		return best ? { root: best, service: this.services.get(best), path: url.slice(best.length) } : null;
	}

	/**
	 * One HTTP exchange of the page. Exchanges of no known service are ignored, except annotation files.
	 * @param {{ method: string, url: string, status: number, requestType?: string | null, body?: string | null,
	 *   responseType?: string | null, response?: string | null }} exchange
	 */
	exchange({ method, url, status, requestType = null, body = null, responseType = null, response = null }) {
		const clean = url.split(/[?#]/)[0];
		for (const service of this.services.values()) {
			const name = service.annotationUrls.get(clean);
			if (name && status === 200 && response) service.annotations[name] ??= response;
		}
		// a service no manifest declared (or whose manifest came from the cache): known by its $batch or $metadata
		const own = /^(.*\/)\$(?:batch|metadata)(?:[?#]|$)/.exec(url);
		if (own && !this.#find(url)) this.service(own[1]);
		const found = this.#find(url);
		if (!found || status >= 300 || response == null) return;
		const { service, root, path } = found;
		const bare = path.split("?")[0];
		if (bare === "$metadata") {
			service.metadata ??= response;
			return;
		}
		if (bare === "$batch") {
			const pairs = pairBatch({ contentType: requestType, body }, { contentType: responseType, body: response });
			for (const ex of pairs) {
				const absolute = new URL(ex.url, root).href;
				const inner = absolute.startsWith(root) ? absolute.slice(root.length) : ex.url;
				service.exchanges.push({ method: ex.method, path: inner, status: ex.status, response: ex.response });
			}
			return;
		}
		service.exchanges.push({ method, path, status, response });
	}

	/** Roots of services that were used but whose $metadata was not seen (the browser had it cached). */
	missingMetadata() {
		return [...this.services].filter(([, s]) => s.exchanges.length && !s.metadata).map(([root]) => root);
	}

	/**
	 * What was recorded, per service: rows per entity set, ready for <EntitySet>.json files.
	 * @returns {{ services: RecordedService[] }}
	 */
	result() {
		const services = [];
		for (const [url, s] of this.services) {
			if (!s.exchanges.length) continue;
			const meta = s.metadata ? parseMetadata(s.metadata) : null;
			const none = { sets: {}, afterChange: [], actions: [] };
			const { sets, afterChange, actions } = meta ? rowsOf(meta, s.exchanges) : none;
			services.push({
				app: s.app, dataSource: s.dataSource, localUri: s.localUri, url,
				version: meta?.version ?? s.version ?? null, metadata: s.metadata, annotations: { ...s.annotations },
				sets, afterChange, actions,
				personal: meta ? personalOf(meta, sets) : {}
			});
		}
		return { services };
	}
}

/** Entity set → its fields with personal data, for the sets that have rows and such fields. */
const personalOf = (meta, sets) => Object.fromEntries(Object.keys(sets)
	.map((name) => [name, meta.sets[name]?.personal ?? []]).filter(([, fields]) => fields.length));

/** The exchanges of one service, read in order, as rows per entity set. */
function rowsOf(meta, exchanges) {
	const rows = new Map(); // set → Map(key → row)
	const created = new Set(); // set + key
	const changed = new Set(); // set + key: changed by the recording
	const late = new Map(); // set + key → fields first seen after the entity changed
	const latest = new Map(); // set + key → the entity as last read (last value wins)
	const watches = new Map(); // set + key → actions called on it, waiting for its next read
	const actions = new Map(); // set + name → RecordedAction
	const keyOf = (set, row) => {
		const values = meta.sets[set].keys.map((k) => row[k]);
		return values.some((v) => v === undefined) ? null : JSON.stringify(values);
	};

	const add = (set, raw, reading, implied = null) => {
		const info = meta.sets[set];
		if (!info || raw == null || typeof raw !== "object") return;
		if (raw.IsActiveEntity === false) return; // a draft: the mock server makes its own
		const row = {};
		// fields the $filter fixed that the answer leaves out ($select): every row of it has them
		for (const [field, value] of Object.entries(implied ?? {})) {
			if (!(field in info.properties) || field in raw) continue;
			row[field] = typedValue(value, info.properties[field], meta.version);
		}
		for (const [field, value] of Object.entries(raw)) {
			if (field === "__metadata" || field.startsWith("@") || field.includes("@odata.")) continue;
			const nav = info.navigation[field];
			if (nav) {
				if (!nav.set || SKIP_NAVIGATION.has(field) || value == null || value.__deferred) continue;
				const children = Array.isArray(value) ? value : Array.isArray(value.results) ? value.results : [value];
				for (const child of children) add(nav.set, child, reading);
				continue;
			}
			row[field] = meta.version === "2.0" ? v2Date(value, info.properties[field]) : value;
		}
		const key = keyOf(set, row);
		if (key === null) return;
		const id = `${set} ${key}`;
		// what an action did: the entity now against before it
		for (const watch of watches.get(id) ?? []) {
			const effects = Object.fromEntries(Object.entries(row)
				.filter(([f, v]) => f in watch.before && !same(watch.before[f], v)));
			const action = watch.action;
			action.seen++;
			action.effects = action.seen === 1 ? effects
				: Object.fromEntries(Object.entries(action.effects)
					.filter(([f, v]) => f in effects && same(effects[f], v)));
		}
		watches.delete(id);
		latest.set(id, { ...latest.get(id), ...row });
		if ("IsActiveEntity" in row) Object.assign(row, { HasActiveEntity: false, HasDraftEntity: false });
		if (created.has(id)) return;
		const table = rows.get(set) ?? rows.set(set, new Map()).get(set);
		const known = table.get(key);
		if (!known) {
			if (!reading) {
				created.add(id); // first seen in the answer to a change: the scenario makes it
				return;
			}
			table.set(key, row);
			return;
		}
		for (const [field, value] of Object.entries(row)) {
			if (field in known) continue; // the first value seen wins
			known[field] = value;
			if (changed.has(id)) (late.get(id) ?? late.set(id, new Set()).get(id)).add(field);
		}
	};

	for (const ex of exchanges) {
		const reading = READ.has(ex.method);
		const path = decodeURIComponent(ex.path.split("?")[0]);
		const segs = segments(path).map(segment);
		// what a change touched: the entity in its URL
		if (!reading && segs.length) {
			const first = segs[0];
			const info = meta.sets[first.name];
			if (info && first.key) {
				const named = Object.keys(first.key).every((k) => !k.startsWith("#"));
				const values = info.keys.map((k, i) => (named ? first.key[k] : first.key[`#${i}`]));
				const typed = values.map((v, i) => typedKey(v, info.properties[info.keys[i]]));
				changed.add(`${first.name} ${JSON.stringify(typed)}`);
			}
		}
		if (!reading && ex.status < 300) watchAction(segs, ex.path);
		if (ex.status >= 300 || !ex.response) continue;
		let json;
		try {
			json = JSON.parse(ex.response);
		} catch {
			continue;
		}
		const set = targetSet(meta, segs, json);
		if (!set) continue;
		const body = json.d ?? json;
		const list = [body.value, body.results, body].find(Array.isArray) ?? [body];
		const implied = reading ? filterEquals(ex.path) : null;
		for (const raw of list) {
			const own = raw?.__metadata?.type ? meta.setOfType[raw.__metadata.type] ?? set : set;
			add(own, raw, reading, own === set ? implied : null);
			// a changed entity: its answer is the state after the change
			if (!reading && raw && meta.sets[own]) {
				const k = keyOf(own, raw);
				if (k) changed.add(`${own} ${k}`);
			}
		}
	}

	/** An action or function import called on one entity: remember the entity as it was, to see what changed. */
	function watchAction(segs, rawPath) {
		const last = segs.at(-1);
		let name, set, keyValues;
		if (meta.version === "4.0" && segs.length >= 2 && last.name.includes(".")) {
			name = last.name.split(".").pop();
			set = meta.sets[segs[0].name] ? segs[0].name : null;
			const info = set && meta.sets[set];
			const named = info && segs[0].key && Object.keys(segs[0].key).every((k) => !k.startsWith("#"));
			keyValues = info && segs[0].key ? info.keys.map((k, i) => (named ? segs[0].key[k] : segs[0].key[`#${i}`])) : null;
		} else if (segs.length === 1 && !meta.sets[last.name] && meta.actions[last.name]) {
			name = last.name;
			set = meta.actions[name].set;
			const query = new URLSearchParams(rawPath.split("?")[1] ?? "");
			keyValues = set ? meta.sets[set].keys.map((k) => query.get(k)?.replace(/^(?:guid|datetime)?'(.*)'$/s, "$1").replace(/''/g, "'")) : null;
		} else {
			return;
		}
		if (!set || !keyValues || DRAFT_ACTIONS.has(name) || keyValues.some((v) => v == null)) return;
		const info = meta.sets[set];
		const id = `${set} ${JSON.stringify(keyValues.map((v, i) => typedKey(v, info.properties[info.keys[i]])))}`;
		changed.add(id);
		const action = actions.get(`${set} ${name}`) ?? actions.set(`${set} ${name}`, {
			name, set, bound: meta.actions[name]?.bound ?? meta.version === "4.0", returns: meta.actions[name]?.returns ?? false,
			keys: info.keys, effects: {}, calls: 0, seen: 0
		}).get(`${set} ${name}`);
		action.calls++;
		const before = latest.get(id);
		if (before) (watches.get(id) ?? watches.set(id, []).get(id)).push({ action, before });
	}

	const sets = {};
	for (const [set, table] of rows) {
		if (!table.size) continue;
		sets[set] = [...table.entries()].sort(([a], [b]) => compareKeys(a, b)).map(([, row]) => row);
	}
	const afterChange = [...late].map(([id, fields]) => {
		const at = id.indexOf(" ");
		return { set: id.slice(0, at), key: id.slice(at + 1), fields: [...fields] };
	});
	return { sets, afterChange, actions: [...actions.values()] };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The fields a read's $filter fixes to one value: `Field eq value` joined by `and` at the top
 * (a smart filter bar's "Status: Open"). Parts with `or`, functions or paths fix nothing.
 * @returns {Record<string, string> | null}  field → the literal as written ('O', 5, true)
 */
function filterEquals(path) {
	const filter = new URLSearchParams(path.split("?")[1] ?? "").get("$filter");
	if (!filter) return null;
	const out = {};
	const visit = (expression) => {
		let part = expression.trim();
		while (/^\(.*\)$/s.test(part) && balanced(part.slice(1, -1))) part = part.slice(1, -1).trim();
		const parts = splitAnd(part);
		if (parts.length > 1) {
			parts.forEach(visit);
			return;
		}
		const m = /^(\w+) eq ('(?:[^']|'')*'|-?\d+(?:\.\d+)?[mMdDfFlL]?|true|false)$/.exec(part);
		if (m) out[m[1]] = m[2];
	};
	visit(filter);
	return Object.keys(out).length ? out : null;
}
/** `a and (b or c) and d` → its parts at the top level */
function splitAnd(text) {
	const parts = [];
	let depth = 0, quoted = false, start = 0;
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (c === "'") quoted = !quoted;
		else if (!quoted && c === "(") depth++;
		else if (!quoted && c === ")") depth--;
		else if (!quoted && !depth && text.slice(i, i + 5).toLowerCase() === " and ") {
			parts.push(text.slice(start, i));
			start = i + 5;
			i += 4;
		}
	}
	parts.push(text.slice(start));
	return parts;
}
const balanced = (text) => {
	let depth = 0, quoted = false;
	for (const c of text) {
		if (c === "'") quoted = !quoted;
		else if (!quoted && c === "(") depth++;
		else if (!quoted && c === ")" && --depth < 0) return false;
	}
	return depth === 0;
};

/** A $filter literal as the field's rows have it (V2: decimals and 64-bit numbers are strings). */
function typedValue(literal, type, version) {
	if (literal.startsWith("'")) return literal.slice(1, -1).replace(/''/g, "'");
	if (literal === "true" || literal === "false") return literal === "true";
	const number = literal.replace(/[mMdDfFlL]$/, "");
	if (version === "2.0" && /^Edm\.(?:Decimal|Int64)$/.test(type ?? "")) return number;
	return Number(number);
}

/** A key value from a URL as the row has it: numbers and booleans unquoted. */
function typedKey(value, type) {
	if (value === undefined) return undefined;
	if (type === "Edm.Boolean") return value === "true";
	if (/^Edm\.(?:Int16|Int32|Byte|SByte|Double|Single)$/.test(type ?? "")) return Number(value);
	return value;
}

/** The entity set the answer to this path holds: from @odata.context (V4), else by walking the path. */
function targetSet(meta, segs, json) {
	const context = typeof json["@odata.context"] === "string" ? json["@odata.context"].split("#")[1] : null;
	if (context) {
		const parts = segments(context.replace(/\/\$entity$/, "")).map(segment);
		let set = meta.sets[parts[0]?.name] ? parts[0].name : meta.setOfType[parts[0]?.name] ?? null;
		for (const p of parts.slice(1)) set = set && meta.sets[set]?.navigation[p.name]?.set;
		if (set && meta.sets[set]) return set;
	}
	let set = null;
	for (const [i, s] of segs.entries()) {
		if (i === 0) {
			set = meta.sets[s.name] ? s.name : null;
			if (!set) break;
			continue;
		}
		const nav = meta.sets[set]?.navigation[s.name];
		if (nav?.set) set = nav.set;
		else if (!s.name.includes(".")) return null; // a property, $count, $value: no rows
	}
	if (set) return set;
	// a function import (V2): the rows say their type
	const first = json.d?.results?.[0] ?? json.d;
	return first?.__metadata?.type ? meta.setOfType[first.__metadata.type] ?? null : null;
}

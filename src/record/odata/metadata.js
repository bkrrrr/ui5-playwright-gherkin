// An OData service's $metadata (V2 or V4), read for what recording data needs: the entity sets,
// their keys and property types, where each navigation property leads, and which fields hold
// personal data (for pseudonymising).

import { all, childrenOf, parseXml } from "./xml.js";

/**
 * @typedef {object} EntitySetInfo
 * @property {string} type  the entity type, namespace-qualified
 * @property {string[]} keys
 * @property {Record<string, string>} properties  name → Edm type
 * @property {Record<string, { set: string | null, many: boolean }>} navigation  name → the set it leads to
 * @property {string[]} personal  fields that hold personal data (annotations, sap:semantics)
 *
 * @typedef {object} ServiceMetadata
 * @property {"2.0" | "4.0"} version
 * @property {Record<string, EntitySetInfo>} sets
 * @property {Record<string, string>} setOfType  entity type → its (first) entity set
 * @property {Record<string, { set: string | null, bound: boolean, returns: boolean, parameters: string[] }>} actions
 *   actions and functions (V4), function imports (V2) by name: the entity set they act on, and whether
 *   the mock server calls them in that set's file (bound) or in EntityContainer.js
 */

const PERSONAL_TERMS = /(?:^|\.)(?:PersonalData(?:\.v1)?\.(?:IsPotentiallyPersonal|IsPotentiallySensitive))$/;
const PERSONAL_SEMANTICS = new Set(["email", "tel", "givenname", "familyname", "middlename", "name", "nickname",
	"honorific", "suffix", "street", "city", "zip", "country", "bday", "pobox", "org", "title"]);

/**
 * @param {string} xml  the $metadata document
 * @returns {ServiceMetadata}
 */
export function parseMetadata(xml) {
	const root = parseXml(xml);
	const version = /^4/.test(root.attrs.Version ?? "") ? "4.0" : "2.0";
	const schemas = all(root, "Schema");
	// aliases and namespaces both qualify names: SAP.Type and com.sap.Type mean the same
	const alias = new Map(schemas.filter((s) => s.attrs.Alias).map((s) => [s.attrs.Alias, s.attrs.Namespace]));
	const qualify = (name) => {
		const dot = name.lastIndexOf(".");
		if (dot < 0) return name;
		const ns = name.slice(0, dot);
		return `${alias.get(ns) ?? ns}${name.slice(dot)}`;
	};
	const strip = (type) => type.replace(/^Collection\((.*)\)$/, "$1");

	// qualified name → { keys, properties, personal, nav: [{ name, type?, many, relationship?, toRole? }], base }
	const types = new Map();
	const associations = new Map(); // V2: qualified association → { role: { type, many } }
	for (const schema of schemas) {
		const ns = schema.attrs.Namespace;
		for (const t of [...childrenOf(schema, "EntityType"), ...childrenOf(schema, "ComplexType")]) {
			const key = childrenOf(t, "Key")[0];
			types.set(`${ns}.${t.attrs.Name}`, {
				keys: key ? childrenOf(key, "PropertyRef").map((r) => r.attrs.Name) : null,
				properties: Object.fromEntries(childrenOf(t, "Property").map((p) => [p.attrs.Name, p.attrs.Type])),
				personal: childrenOf(t, "Property").filter((p) => PERSONAL_SEMANTICS.has(p.attrs.semantics)
					|| childrenOf(p, "Annotation").some((a) => PERSONAL_TERMS.test(qualify(a.attrs.Term ?? "")))).map((p) => p.attrs.Name),
				nav: childrenOf(t, "NavigationProperty").map((n) => ({
					name: n.attrs.Name, type: n.attrs.Type && qualify(strip(n.attrs.Type)), many: /^Collection\(/.test(n.attrs.Type ?? ""),
					relationship: n.attrs.Relationship && qualify(n.attrs.Relationship), toRole: n.attrs.ToRole
				})),
				base: t.attrs.BaseType && qualify(t.attrs.BaseType)
			});
		}
		for (const a of childrenOf(schema, "Association")) {
			associations.set(`${ns}.${a.attrs.Name}`, Object.fromEntries(childrenOf(a, "End").map((e) =>
				[e.attrs.Role, { type: qualify(e.attrs.Type), many: e.attrs.Multiplicity === "*" }])));
		}
	}
	// personal data from Annotations blocks: Target="ns.Type/Property"
	for (const block of all(root, "Annotations")) {
		const [target, prop] = (block.attrs.Target ?? "").split("/");
		if (!prop || !childrenOf(block, "Annotation").some((a) => PERSONAL_TERMS.test(qualify(a.attrs.Term ?? "")))) continue;
		types.get(qualify(target))?.personal.push(prop);
	}
	const resolved = (name) => { // a type with its base types' keys, properties and navigation
		const t = types.get(name);
		if (!t) return null;
		const base = t.base ? resolved(t.base) : null;
		return {
			keys: t.keys ?? base?.keys ?? [],
			properties: { ...base?.properties, ...t.properties },
			personal: [...new Set([...(base?.personal ?? []), ...t.personal])],
			nav: [...(base?.nav ?? []), ...t.nav]
		};
	};

	const sets = {};
	const setOfType = {};
	const bindings = new Map(); // V4: set → { path → target set }
	const assocSets = new Map(); // V2: association → { role → set }
	for (const container of all(root, "EntityContainer")) {
		for (const s of [...childrenOf(container, "EntitySet"), ...childrenOf(container, "Singleton")]) {
			const type = qualify(s.attrs.EntityType ?? s.attrs.Type);
			bindings.set(s.attrs.Name, Object.fromEntries(childrenOf(s, "NavigationPropertyBinding").map((b) =>
				[b.attrs.Path, b.attrs.Target.split("/").at(-1)])));
			sets[s.attrs.Name] = { type, keys: [], properties: {}, navigation: {}, personal: [] };
			setOfType[type] ??= s.attrs.Name;
		}
		for (const a of childrenOf(container, "AssociationSet")) {
			assocSets.set(qualify(a.attrs.Association), Object.fromEntries(childrenOf(a, "End").map((e) => [e.attrs.Role, e.attrs.EntitySet])));
		}
	}
	for (const [name, set] of Object.entries(sets)) {
		const t = resolved(set.type);
		if (!t) continue;
		set.keys = t.keys;
		set.properties = t.properties;
		set.personal = t.personal;
		for (const nav of t.nav) {
			if (version === "4.0") {
				const target = bindings.get(name)?.[nav.name] ?? setOfType[nav.type] ?? null;
				set.navigation[nav.name] = { set: target, many: nav.many };
			} else {
				const end = associations.get(nav.relationship)?.[nav.toRole];
				const target = assocSets.get(nav.relationship)?.[nav.toRole] ?? (end && setOfType[end.type]) ?? null;
				set.navigation[nav.name] = { set: target, many: !!end?.many };
			}
		}
	}
	const actions = {};
	for (const schema of schemas) {
		for (const a of [...childrenOf(schema, "Action"), ...childrenOf(schema, "Function")]) {
			const parameters = childrenOf(a, "Parameter");
			const bound = a.attrs.IsBound === "true";
			const type = bound && parameters[0] ? qualify(strip(parameters[0].attrs.Type)) : null;
			actions[a.attrs.Name] ??= {
				set: type ? setOfType[type] ?? null : null, bound, returns: childrenOf(a, "ReturnType").length > 0,
				parameters: parameters.map((p) => p.attrs.Name)
			};
		}
	}
	for (const container of all(root, "EntityContainer")) {
		// V2: the mock server calls a function import in its entity set's file when it names the set
		// (EntitySet) or the type it acts on (sap:action-for); else in EntityContainer.js
		for (const f of childrenOf(container, "FunctionImport")) {
			const forType = f.attrs["action-for"] && qualify(f.attrs["action-for"]);
			const set = f.attrs.EntitySet ?? (forType ? setOfType[forType] ?? null : null);
			actions[f.attrs.Name] = {
				set, bound: !!set, returns: !!f.attrs.ReturnType,
				parameters: childrenOf(f, "Parameter").map((p) => p.attrs.Name)
			};
		}
	}
	return { version, sets, setOfType, actions };
}

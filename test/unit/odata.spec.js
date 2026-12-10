// Recording OData data for a mock server: $metadata, $batch, and the rows per entity set as they
// were before the recording changed anything. The fixtures in odata/ are real traffic of the
// abnamo testenv: smart controls over V2 (Approve Travels) and Fiori elements over V4 (sflight).
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { DataCollector } from "../../src/record/odata/collect.js";
import { pairBatch } from "../../src/record/odata/batch.js";
import { defaultMockPaths, mockFiles } from "../../src/record/odata/files.js";
import { parseMetadata } from "../../src/record/odata/metadata.js";
import { Sites } from "../../src/page/Sites.js";
import { mockTenant } from "../../src/fixtures.js";

const traffic = (name) => JSON.parse(readFileSync(new URL(`./odata/${name}.json`, import.meta.url), "utf8"));
const collect = (exchanges) => {
	const data = new DataCollector();
	for (const e of exchanges) if (/manifest\.json/.test(e.url) && e.response) data.manifest(e.url, JSON.parse(e.response));
	for (const e of exchanges) data.exchange(e);
	return data.result().services;
};
const metadataOf = (name) => traffic(name).find((e) => /\$metadata/.test(e.url)).response;

test("$metadata V2: sets, keys, where navigation leads (association sets)", () => {
	const meta = parseMetadata(metadataOf("v2-approve"));
	expect(meta.version).toBe("2.0");
	expect(meta.sets.Travel.keys).toEqual(["TravelUUID"]);
	expect(meta.sets.Travel.navigation.to_Agency).toEqual({ set: "TravelAgency", many: false });
	expect(meta.sets.Travel.properties.BeginDate).toBe("Edm.DateTime");
});

test("$metadata V4: sets, keys, where navigation leads (bindings)", () => {
	const meta = parseMetadata(metadataOf("v4-travel"));
	expect(meta.version).toBe("4.0");
	expect(meta.sets.Travel.keys).toEqual(["TravelUUID", "IsActiveEntity"]);
	expect(meta.sets.Travel.navigation.to_Booking).toEqual({ set: "Booking", many: true });
	expect(meta.sets.Booking.navigation.to_Travel.set).toBe("Travel");
});

test("$metadata: personal data from annotations and sap:semantics", () => {
	const meta = parseMetadata(`<?xml version="1.0"?>
<edmx:Edmx Version="4.0" xmlns:edmx="http://docs.oasis-open.org/odata/ns/edmx"><edmx:DataServices>
<Schema Namespace="my.service" Alias="S">
  <EntityContainer Name="C"><EntitySet Name="People" EntityType="my.service.Person"/></EntityContainer>
  <EntityType Name="Person"><Key><PropertyRef Name="ID"/></Key>
    <Property Name="ID" Type="Edm.String"/><Property Name="Mail" Type="Edm.String"/><Property Name="City" Type="Edm.String"/>
  </EntityType>
  <Annotations Target="S.Person/Mail"><Annotation Term="PersonalData.IsPotentiallyPersonal" Bool="true"/></Annotations>
</Schema></edmx:DataServices></edmx:Edmx>`);
	expect(meta.sets.People.personal).toEqual(["Mail"]);
});

test("$batch: multipart pairs, change sets, a change set that failed as a whole", () => {
	const request = [
		"--b1", "Content-Type: application/http", "", "GET A HTTP/1.1", "", "",
		"--b1", "Content-Type: multipart/mixed; boundary=c1", "",
		"--c1", "Content-Type: application/http", "", "PATCH A('1') HTTP/1.1", "", "{\"x\":1}",
		"--c1", "Content-Type: application/http", "", "PATCH A('2') HTTP/1.1", "", "{\"x\":2}",
		"--c1--", "--b1--", ""].join("\r\n");
	const ok = [
		"--r1", "Content-Type: application/http", "", "HTTP/1.1 200 OK", "", "{\"value\":[]}",
		"--r1", "Content-Type: multipart/mixed; boundary=rc", "",
		"--rc", "Content-Type: application/http", "", "HTTP/1.1 204 No Content", "", "",
		"--rc", "Content-Type: application/http", "", "HTTP/1.1 204 No Content", "", "",
		"--rc--", "--r1--", ""].join("\r\n");
	const pairs = pairBatch({ contentType: "multipart/mixed; boundary=b1", body: request }, { contentType: "multipart/mixed;boundary=r1", body: ok });
	expect(pairs.map((p) => `${p.method} ${p.url} ${p.status}`)).toEqual(["GET A 200", "PATCH A('1') 204", "PATCH A('2') 204"]);
	expect(pairs[0].response).toBe("{\"value\":[]}");
	const failed = [
		"--r1", "Content-Type: application/http", "", "HTTP/1.1 200 OK", "", "{\"value\":[]}",
		"--r1", "Content-Type: application/http", "", "HTTP/1.1 400 Bad Request", "", "{\"error\":{}}",
		"--r1--", ""].join("\r\n");
	const failedPairs = pairBatch({ contentType: "multipart/mixed; boundary=b1", body: request }, { contentType: "multipart/mixed;boundary=r1", body: failed });
	expect(failedPairs.map((p) => p.status)).toEqual([200, 400, 400]);
});

test("$batch: V4 JSON batch, paired by id", () => {
	const pairs = pairBatch(
		{ contentType: "application/json", body: JSON.stringify({ requests: [{ id: "1", method: "GET", url: "A" }, { id: "2", method: "GET", url: "B" }] }) },
		{ contentType: "application/json", body: JSON.stringify({ responses: [{ id: "2", status: 200, body: { value: [2] } }, { id: "1", status: 200, body: { value: [1] } }] }) });
	expect(pairs.map((p) => `${p.url} ${p.response}`)).toEqual(["A {\"value\":[1]}", "B {\"value\":[2]}"]);
});

test("V2 (smart controls): rows per set from $batch, $expand into its own set, ISO dates, no __metadata", () => {
	const [service] = collect(traffic("v2-approve"));
	expect(service).toMatchObject({ app: "sap.abnamo.approvetravels", dataSource: "mainService", version: "2.0" });
	expect(service.url).toMatch(/\/odata\/v2\/smart\/$/);
	expect(Object.keys(service.sets).sort()).toEqual(["Passenger", "Travel", "TravelAgency", "TravelStatus"]);
	expect(service.sets.Travel).toHaveLength(30);
	const travel = service.sets.Travel[0];
	expect(travel).not.toHaveProperty("__metadata");
	expect(travel).not.toHaveProperty("to_Agency");
	expect(travel.BeginDate).toMatch(/^\d{4}-\d\d-\d\dT00:00:00$/);
	expect(service.sets.TravelStatus.map((s) => s.code).sort()).toEqual(["A", "O", "X"]);
});

test("V2: a travel accepted while recording is still open in the data (the state before the change)", () => {
	const exchanges = traffic("v2-accept");
	const accepted = /acceptTravel\?TravelUUID='(\w+)'/.exec(exchanges.map((e) => e.body ?? "").join("\n"))[1];
	const [service] = collect(exchanges);
	expect(service.sets.Travel.find((t) => t.TravelUUID === accepted).StatusName).toBe("Open");
});

test("V4 (Fiori elements, draft): only active entities, draft flags reset, an edit leaves the data as it was", () => {
	const exchanges = traffic("v4-edit");
	const edited = /PATCH Travel\(TravelUUID='(\w+)'/.exec(exchanges.map((e) => e.body ?? "").join("\n"))[1];
	const [service] = collect(exchanges);
	expect(service.version).toBe("4.0");
	const travel = service.sets.Travel.find((t) => t.TravelUUID === edited);
	expect(travel.IsActiveEntity).toBe(true);
	expect(travel).toMatchObject({ HasDraftEntity: false, HasActiveEntity: false });
	expect(travel.Description).not.toMatch(/Recorded edit/);
	expect(service.sets.Booking.length).toBeGreaterThan(0);
	expect(service.sets).not.toHaveProperty("DraftAdministrativeData");
	for (const rows of Object.values(service.sets)) for (const row of rows) expect(Object.keys(row).some((k) => k.startsWith("@"))).toBe(false);
});

const SMALL = `<edmx:Edmx Version="4.0" xmlns:edmx="http://docs.oasis-open.org/odata/ns/edmx"><edmx:DataServices>
<Schema Namespace="s"><EntityContainer Name="C"><EntitySet Name="Orders" EntityType="s.Order"/></EntityContainer>
<EntityType Name="Order"><Key><PropertyRef Name="ID"/></Key><Property Name="ID" Type="Edm.Int32"/>
<Property Name="Status" Type="Edm.String"/><Property Name="Note" Type="Edm.String"/></EntityType></Schema>
</edmx:DataServices></edmx:Edmx>`;
const small = () => {
	const data = new DataCollector();
	data.service("https://x.test/srv/", { app: "my.app" });
	data.exchange({ method: "GET", url: "https://x.test/srv/$metadata", status: 200, response: SMALL });
	return data;
};
const json = (value) => JSON.stringify(value);

test("an entity the recording created is left out, also when it is read again later", () => {
	const data = small();
	data.exchange({ method: "GET", url: "https://x.test/srv/Orders", status: 200, response: json({ value: [{ ID: 1, Status: "open" }] }) });
	data.exchange({ method: "POST", url: "https://x.test/srv/Orders", status: 201, response: json({ ID: 2, Status: "new" }) });
	data.exchange({ method: "GET", url: "https://x.test/srv/Orders", status: 200, response: json({ value: [{ ID: 1, Status: "open" }, { ID: 2, Status: "new" }] }) });
	expect(data.result().services[0].sets.Orders).toEqual([{ ID: 1, Status: "open" }]);
});

test("first value wins; fields first seen after a change are kept and reported", () => {
	const data = small();
	data.exchange({ method: "GET", url: "https://x.test/srv/Orders", status: 200, response: json({ value: [{ ID: 1, Status: "open" }] }) });
	data.exchange({ method: "PATCH", url: "https://x.test/srv/Orders(1)", status: 200, response: json({ ID: 1, Status: "done", Note: "changed" }) });
	data.exchange({ method: "GET", url: "https://x.test/srv/Orders(1)", status: 200, response: json({ ID: 1, Status: "done", Note: "changed" }) });
	const [service] = data.result().services;
	expect(service.sets.Orders).toEqual([{ ID: 1, Status: "open", Note: "changed" }]);
	expect(service.afterChange).toEqual([{ set: "Orders", key: "[1]", fields: ["Note"] }]);
});

test("fields the $filter fixed are added to the rows that leave them out ($select): the mock can filter on them", () => {
	const data = small();
	const list = (filter) => data.exchange({ method: "GET", url: `https://x.test/srv/Orders?$select=ID,Note&$filter=${encodeURIComponent(filter)}`,
		status: 200, response: json({ value: [{ ID: 1, Note: "a" }, { ID: 2, Note: "b" }] }) });
	list("(Status eq 'open' and ID gt 0)");
	list("Status eq 'done' or Status eq 'open'"); // fixes nothing
	expect(data.result().services[0].sets.Orders).toEqual([{ Status: "open", ID: 1, Note: "a" }, { Status: "open", ID: 2, Note: "b" }]);
	const other = small();
	other.exchange({ method: "GET", url: "https://x.test/srv/Orders?$filter=Note eq 'it''s' and Status eq 'x'", status: 200,
		response: json({ value: [{ ID: 3, Status: "y" }] }) });
	expect(other.result().services[0].sets.Orders).toEqual([{ Note: "it's", ID: 3, Status: "y" }]); // what the row says stays
});

test("a service no manifest declared is found by its $batch; a missing $metadata is reported", () => {
	const data = new DataCollector();
	data.exchange({ method: "POST", url: "https://x.test/other/$batch", status: 200, requestType: "application/json",
		body: json({ requests: [{ id: "1", method: "GET", url: "Orders" }] }), responseType: "application/json",
		response: json({ responses: [{ id: "1", status: 200, body: { value: [{ ID: 1 }] } }] }) });
	expect(data.missingMetadata()).toEqual(["https://x.test/other/"]);
});

test("in the browser (the launchpad tile): the app frame's XMLHttpRequest and fetch are watched, also after it reloads", async ({ page }) => {
	const files = {
		"/host.html": ["text/html", `<iframe id="f"></iframe><script type="module">
			import { watchFrameData } from "/src/record/odata/frame.js";
			const frame = document.getElementById("f");
			window.watching = watchFrameData(frame);
			frame.src = "/app/index.html";
		</script>`],
		// the app: its manifest first, its OData later (as UI5 does, after loading itself)
		"/app/index.html": ["text/html", `<script>
			setTimeout(async () => {
				await fetch("/app/manifest.json");
				const xhr = new XMLHttpRequest();
				xhr.open("GET", "/srv/$metadata");
				xhr.onload = async () => {
					await fetch("/srv/Orders?$filter=Status eq 'open'");
					if (!sessionStorage.again) { sessionStorage.again = 1; location.reload(); } else window.done = true;
				};
				xhr.send();
			}, 100);
		</script>`],
		"/app/manifest.json": ["application/json", json({ "sap.app": { id: "my.app", dataSources: { mainService: { uri: "/srv/", type: "OData" } } } })],
		"/srv/$metadata": ["application/xml", SMALL],
		"/srv/Orders": ["application/json", json({ value: [{ ID: 1, Note: "a" }] })]
	};
	await page.route("http://app.test/**", async (route) => {
		const { pathname } = new URL(route.request().url());
		if (pathname.startsWith("/src/")) {
			return route.fulfill({ contentType: "text/javascript", body: readFileSync(new URL(`../..${pathname}`, import.meta.url), "utf8") });
		}
		const file = files[pathname];
		return file ? route.fulfill({ contentType: file[0], body: file[1] }) : route.fulfill({ status: 404 });
	});
	await page.goto("http://app.test/host.html");
	const frame = page.frameLocator("#f");
	const done = () => page.frames()[1]?.evaluate(() => globalThis.done === true).catch(() => false);
	await expect.poll(done, { timeout: 15_000 }).toBe(true);
	await expect(frame.locator("body")).toBeAttached();
	const data = await page.evaluate(() => globalThis.watching.stop());
	expect(data.services.map((s) => [s.app, s.url])).toEqual([["my.app", "http://app.test/srv/"]]);
	expect(data.services[0].sets.Orders).toEqual([{ Status: "open", ID: 1, Note: "a" }]);
});

test("sites: more URL parameters (a mock tenant) before the #hash", () => {
	const sites = new Sites({ App: "test/flp.html#app-preview" }, "EN", "none", { "sap-client": "t1" });
	expect(sites.url("App")).toBe("test/flp.html?sap-language=EN&sap-ui-animation-mode=none&sap-client=t1#app-preview");
});

test("mock tenants: one per test, one per journey, a new one on a retry", () => {
	const info = (testId, file, tags = [], retry = 0) => ({ testId, file, tags, retry });
	expect(mockTenant(info("a", "f.feature"))).not.toBe(mockTenant(info("b", "f.feature")));
	expect(mockTenant(info("a", "j.feature", ["@journey"]))).toBe(mockTenant(info("b", "j.feature", ["@journey"])));
	expect(mockTenant(info("a", "f.feature", [], 1))).not.toBe(mockTenant(info("a", "f.feature")));
	expect(mockTenant(info("a", "f.feature"))).toMatch(/^t[0-9a-z]+$/);
});

test("mock server files: metadata.xml and <EntitySet>.json where the UI5 tooling expects them", () => {
	const [service] = collect(traffic("v2-approve"));
	const paths = defaultMockPaths(service);
	expect(paths).toEqual({ metadataPath: "webapp/localService/mainService/metadata.xml", dataPath: "webapp/localService/mainService/data" });
	expect(defaultMockPaths({ ...service, localUri: "localService/main/metadata.xml" }, "app/webapp").dataPath).toBe("app/webapp/localService/main/data");
	const { files, sets } = mockFiles(service, paths);
	expect(Object.keys(files).sort()).toEqual([
		"webapp/localService/mainService/data/Passenger.json", "webapp/localService/mainService/data/Travel.json",
		"webapp/localService/mainService/data/TravelAgency.json", "webapp/localService/mainService/data/TravelStatus.json",
		"webapp/localService/mainService/metadata.xml"]);
	expect(JSON.parse(files["webapp/localService/mainService/data/Travel.json"])).toHaveLength(30);
	expect(sets.Travel).toEqual({ added: 30, differ: 0, total: 30 });
});

test("mock server files: rows of files that exist stay; only new keys are added, or replaced on request", () => {
	const data = small();
	data.exchange({ method: "GET", url: "https://x.test/srv/Orders", status: 200, response: json({ value: [{ ID: 1, Status: "open" }, { ID: 3, Status: "new" }] }) });
	const [service] = data.result().services;
	const where = { metadataPath: "w/metadata.xml", dataPath: "w/data" };
	const existing = { "w/metadata.xml": SMALL, "w/data/Orders.json": json([{ ID: 1, Status: "hand-made" }, { ID: 2, Status: "kept" }]) };
	const read = (path) => existing[path] ?? null;
	const merged = mockFiles(service, { ...where, read });
	expect(Object.keys(merged.files)).toEqual(["w/data/Orders.json"]);
	expect(JSON.parse(merged.files["w/data/Orders.json"]).map((r) => r.Status)).toEqual(["hand-made", "kept", "new"]);
	expect(merged.sets.Orders).toEqual({ added: 1, differ: 1, total: 3 });
	const replaced = mockFiles(service, { ...where, read, replace: true });
	expect(JSON.parse(replaced.files["w/data/Orders.json"]).map((r) => r.Status)).toEqual(["open", "kept", "new"]);
	expect(mockFiles(service, { ...where, read: (path) => (path === "w/metadata.xml" ? "<other/>" : null) }).metadataDiffers).toBe(true);
});

test("actions: what an action did is recorded (V2 function import, sap:action-for: in Travel.js)", () => {
	const [service] = collect(traffic("v2-accept"));
	expect(service.actions).toEqual([{ name: "Travel_acceptTravel", set: "Travel", bound: true, returns: false,
		keys: ["TravelUUID"], effects: { StatusName: "Accepted" }, calls: 1, seen: 1 }]);
	const { files } = mockFiles(service, defaultMockPaths(service));
	const code = files["webapp/localService/mainService/data/Travel.js"];
	expect(code).toContain("module.exports = {");
	expect(code).toContain("\"StatusName\": \"Accepted\"");
	// a module the mock server can load, whose executeAction sets the recorded fields
	const module = { exports: {} };
	new Function("module", code)(module);
	expect(typeof module.exports.executeAction).toBe("function");
});

test("actions: the generated executeAction merges the effects into the row it finds by the URL's key", async () => {
	const [service] = collect(traffic("v2-accept"));
	const module = { exports: {} };
	new Function("module", mockFiles(service, defaultMockPaths(service)).files["webapp/localService/mainService/data/Travel.js"])(module);
	const rows = [{ TravelUUID: "A1", StatusName: "Open", Description: "Trip" }];
	const updates = [];
	const entity = {
		fetchEntries: async (keys) => rows.filter((r) => r.TravelUUID === keys.TravelUUID),
		updateEntry: async (keys, data) => updates.push([keys, data])
	};
	const self = { base: { getEntityInterface: async () => entity }, throwError: (m) => { throw new Error(m); } };
	const request = { allParams: new URLSearchParams("sap-client=t1&TravelUUID='A1'") };
	const answer = await module.exports.executeAction.call(self, { name: "Travel_acceptTravel" }, {}, {}, request);
	expect(answer).toBeUndefined(); // no return type
	expect(updates).toEqual([[{ TravelUUID: "A1" }, { TravelUUID: "A1", StatusName: "Accepted", Description: "Trip" }]]);
});

test("actions: an ES module app gets export default; an action file that exists is kept", () => {
	const [service] = collect(traffic("v2-accept"));
	const paths = defaultMockPaths(service);
	expect(mockFiles(service, { ...paths, esm: true }).files["webapp/localService/mainService/data/Travel.js"]).toContain("export default {");
	const kept = mockFiles(service, { ...paths, read: (p) => (p.endsWith("Travel.js") ? "// mine" : null) });
	expect(kept.files).not.toHaveProperty("webapp/localService/mainService/data/Travel.js");
	expect(kept.kept).toEqual(["webapp/localService/mainService/data/Travel.js"]);
});

test("actions: V4 draft actions are the mock server's own, not recorded", () => {
	const [service] = collect(traffic("v4-edit"));
	expect(service.actions.map((a) => a.name)).not.toContain("draftEdit");
});

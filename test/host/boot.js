sap.ui.define(["sap/ui/core/ComponentContainer"], (ComponentContainer) => {
	"use strict";
	// sample.html?id=Button (sap.m) or sample.html?id=sap.f/DynamicPageFreeStyle
	const param = new URLSearchParams(window.location.search).get("id");
	const [lib, id] = param.includes("/") ? param.split("/") : ["sap.m", param];
	const libPath = lib.replace(/\./g, "/");
	const folder = "test-resources/" + libPath + "/demokit/sample/" + id + "/";
	document.title = param + " - UI5 sample host";
	// samples are named <lib>.sample.<Name> (sap.ui.mdc: <lib>.demokit.sample.<Name>)
	sap.ui.loader.config({
		paths: {
			[libPath + "/sample"]: "test-resources/" + libPath + "/demokit/sample",
			[libPath + "/demokit/sample"]: "test-resources/" + libPath + "/demokit/sample"
		}
	});

	// Like the demo kit: a sample either runs on its own page ("iframe" in its manifest)
	// or is a component placed in a container. For an OPA sample we host the app it tests.
	fetch(folder + "manifest.json").then((r) => r.json()).then((manifest) => {
		const own = manifest["sap.ui5"]?.config?.sample?.iframe;
		if (own) {
			window.location.replace(folder + (own.includes(".qunit.") ? "applicationUnderTest/index.html" : own));
			return;
		}
		// some samples reuse another sample's component: its id says which
		const appId = manifest["sap.app"]?.id || "";
		const name = appId.endsWith("." + id) ? appId : lib + ".sample." + id;
		// the component's namespace may be outside its library (mdc.sample.X): it lives in this folder
		sap.ui.loader.config({ paths: { [name.replace(/\./g, "/")]: folder.slice(0, -1) } });
		new ComponentContainer({
			name: name,
			manifest: true,
			height: "100%",
			async: true,
			settings: { id: "sample" }
		}).placeAt("content");
	});
});

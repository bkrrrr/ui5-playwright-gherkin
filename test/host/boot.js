sap.ui.define(["sap/ui/core/ComponentContainer"], (ComponentContainer) => {
	"use strict";
	const id = new URLSearchParams(window.location.search).get("id");
	const folder = sap.ui.require.toUrl("sap/m/sample/" + id) + "/";
	document.title = id + " - UI5 sample host";

	// Like the demo kit: a sample either runs on its own page ("iframe" in its manifest)
	// or is a component placed in a container. For an OPA sample we host the app it tests.
	fetch(folder + "manifest.json").then((r) => r.json()).then((manifest) => {
		const own = manifest["sap.ui5"]?.config?.sample?.iframe;
		if (own) {
			window.location.replace(folder + (own.includes(".qunit.") ? "applicationUnderTest/index.html" : own));
			return;
		}
		new ComponentContainer({
			name: "sap.m.sample." + id,
			manifest: true,
			height: "100%",
			async: true,
			settings: { id: "sample" }
		}).placeAt("content");
	});
});

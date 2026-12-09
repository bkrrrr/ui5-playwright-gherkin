// The URL of a site: its pattern filled in, the app's language and UI5's animation mode added.
import { expect, test } from "@playwright/test";
import { Sites } from "../../src/page/Sites.js";

test("adds sap-language and sap-ui-animation-mode before the #hash", () => {
	const sites = new Sites({ Shell: "flp.html#Travel-manage" }, "EN", "none");
	expect(sites.url("Shell")).toBe("flp.html?sap-language=EN&sap-ui-animation-mode=none#Travel-manage");
});

test("keeps what the URL says itself, and adds nothing that is not set", () => {
	const sites = new Sites({ Own: "app.html?sap-ui-animation-mode=full&x=1", Plain: "app.html" }, undefined, "none");
	expect(sites.url("Own")).toBe("app.html?sap-ui-animation-mode=full&x=1");
	expect(new Sites({ Plain: "app.html" }).url("Plain")).toBe("app.html");
});

test("fills the name and the parameters", () => {
	const sites = new Sites({ "*": "sample.html?id={name}&v={0}" }, undefined, "none");
	expect(sites.url("Button", ["2"])).toBe("sample.html?id=Button&v=2&sap-ui-animation-mode=none");
});

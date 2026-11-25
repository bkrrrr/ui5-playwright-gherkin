// Samples of UI5's own test tools (OPA, QUnit, test recorder, support assistant, gherkin)
// are another testing approach, not apps: they are skipped.

const TEST_TOOL_NAME = /^opa|qunit|testrecorder|supportassistant|gherkin/i;
const TEST_TOOL_FILE = /\.qunit\.|(^|\/)opa|journeys?\/|(^|\/)test\/|testsuite|gherkin|\.feature$/i;

/** @param {import("./SampleHost.js").SampleHost} host */
export async function isTestToolSample(host, name) {
	if (TEST_TOOL_NAME.test(name.split("/")[1])) {
		return true;
	}
	const manifest = await (await fetch(host.folder(name) + "manifest.json")).json().catch(() => ({}));
	const sample = manifest["sap.ui5"]?.config?.sample || {};
	return TEST_TOOL_FILE.test(sample.iframe || "") || (sample.files || []).some((file) => TEST_TOOL_FILE.test(file));
}

// Recording steps from what a user does: name an element the way the steps name it
// (describe), and turn interactions into steps (toSteps). Hosts (the browser playground, a CLI)
// capture the interactions; see README "Recording".

export { describe, quote, targetText, locationText } from "./describe.js";
export { facts } from "./facts.js";
export { toSteps } from "./steps.js";
export { countCheck } from "./count.js";
export { Recorder } from "./Recorder.js";

export {
	DataCollector, ODataRecorder, defaultMockPaths, mockFiles, pairBatch, parseMetadata, parseMultipart, watchFrameData
} from "ui5-odata-vault/record";

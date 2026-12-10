// Recording steps from what a user does: name an element the way the steps name it
// (describe), and turn interactions into steps (toSteps). Hosts (the browser playground, a CLI)
// capture the interactions; see README "Recording".

export { describe, quote, targetText, locationText } from "./describe.js";
export { facts } from "./facts.js";
export { toSteps } from "./steps.js";
export { countCheck } from "./count.js";
export { Recorder } from "./Recorder.js";
export { DataCollector } from "./odata/collect.js";
export { ODataRecorder } from "./odata/ODataRecorder.js";
export { parseMetadata } from "./odata/metadata.js";
export { pairBatch, parseMultipart } from "./odata/batch.js";
export { defaultMockPaths, mockFiles } from "./odata/files.js";
export { watchFrameData } from "./odata/frame.js";

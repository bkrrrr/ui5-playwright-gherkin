// The flags and hooks the recorder puts on the page (src/record/capture.js and Recorder.js).
interface Window {
	__ui5gCapture?: boolean;
	__ui5gRecord?: (event: unknown) => void;
	__ui5gRecordOff?: boolean;
	__ui5gReplaying?: boolean;
	__ui5gMenu?: (steps: string[], x: number, y: number) => void;
}

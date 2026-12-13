// Diagnostics, off by default: UI5_DEBUG names the topics to log, comma-separated, or * for all
// (UI5_DEBUG=load). Read on each call, so a test or a long-running process can switch it. In the
// browser (a page over a frame) there is no environment: always off.

/** @param {string} topic */
export function debugging(topic) {
	const topics = (globalThis.process?.env?.UI5_DEBUG ?? "").split(",").map((t) => t.trim());
	return topics.includes(topic) || topics.includes("*");
}

/** Logs to stderr when the topic is on. @param {string} topic @param {...unknown} parts */
export function debug(topic, ...parts) {
	if (debugging(topic)) console.error(`[ui5:${topic}]`, ...parts);
}

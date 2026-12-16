// `#step` in a browser bundle (the `browser` condition): no Playwright report there, so the nested step just runs.

/** A nested step of the running step: in a browser driver, its body runs as part of the step. */
export const nestedStep = (title, body) => body();

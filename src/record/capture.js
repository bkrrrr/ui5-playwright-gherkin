// What the recorder runs in the app's page (page.addInitScript(capture, options)): it watches what
// the user does and reports it, in order, to the recorder (window.__ui5gRecord). Self-contained:
// no imports, no closures. Like facts.js, it only reads the DOM.
//
// Clicks are held back (the page does not see them yet): the recorder names the element while the
// page still looks as the user saw it, then does the click itself, the way a step does it. While
// it does, `window.__ui5gReplaying` is set and events pass through.
// Typing stays native; a changed field is reported before the next click, key or check.
// Right-click asks for checks; the recorder answers with window.__ui5gMenu(steps, x, y).
//
// Elements are passed as marks: data-ui5g-target="<n>" on the element acted on, and
// data-ui5g-press="<n>" on the control a replayed click presses.

/**
 * @param {{ hoverable: string, editable: string, hint: string }} options
 */
export function capture({ hoverable, editable, hint }) {
	if (window.__ui5gCapture) return;
	window.__ui5gCapture = true;
	const send = (event) => window.__ui5gRecord?.(event);
	let count = 0;
	const mark = (attribute, el) => {
		const known = el.getAttribute(attribute); // written into, then clicked: both events are still to be handled
		if (known) return known;
		const id = String(++count);
		el.setAttribute(attribute, id);
		return id;
	};

	// The recorder's own overlay: a box around the control under the mouse, a hint, the check menu.
	let host = null;
	let box = null;
	let menu = null;
	const overlay = () => {
		if (host?.isConnected || !document.body) return;
		host = document.createElement("ui5g-recorder");
		const root = host.attachShadow({ mode: "open" });
		root.innerHTML = `<style>
			:host { all: initial; }
			.box { position: fixed; z-index: 2147483646; pointer-events: none; border: 2px solid #0070f2; border-radius: 6px; }
			.box span { position: absolute; top: 100%; left: 0; margin-top: 2px; padding: 1px 6px; border-radius: 4px;
				background: #0070f2; color: #fff; font: 12px system-ui, sans-serif; white-space: nowrap; }
			.menu { position: fixed; z-index: 2147483647; margin: 0; padding: 4px; list-style: none; background: #fff; color: #1d2d3e;
				border-radius: 8px; box-shadow: 0 4px 16px rgba(0,0,0,.25); font: 14px system-ui, sans-serif; max-width: 40rem; }
			.menu li { padding: 6px 10px; border-radius: 4px; cursor: pointer; }
			.menu li:hover, .menu li:focus { background: #eaf2fe; outline: none; }
			.menu li.title { cursor: default; background: none; color: #556b82; font-size: 12px; }
		</style><div class="box" hidden><span></span></div><ul class="menu" role="menu" hidden></ul>`;
		box = root.querySelector(".box");
		box.firstChild.textContent = hint;
		menu = root.querySelector(".menu");
		menu.addEventListener("click", (e) => {
			const item = e.target.closest("li[data-step]");
			if (!item) return;
			menu.hidden = true;
			send({ kind: "checked", step: item.dataset.step });
		});
		document.documentElement.append(host);
	};
	const inOverlay = (e) => !!host && e.composedPath().includes(host);
	// not while the recorder is stopped (a page that stays open after recording), nor its own replays
	const live = (e) => e.isTrusted && window.__ui5gRecordOff !== true && !window.__ui5gReplaying && !inOverlay(e);

	window.__ui5gMenu = (steps, x, y) => {
		overlay();
		const title = document.createElement("li");
		title.className = "title";
		title.textContent = "Check (Escape: none)";
		menu.replaceChildren(title, ...steps.map((step) => {
			const item = document.createElement("li");
			item.setAttribute("role", "menuitem");
			item.tabIndex = 0;
			item.dataset.step = step;
			item.textContent = step.replace(/^Then /, "");
			return item;
		}));
		Object.assign(menu.style, { left: `${Math.min(x, window.innerWidth - 320)}px`, top: `${y}px` });
		menu.hidden = false;
	};

	// The fields typed into, in order (not just the focused one: a click into the next field moves
	// the focus first), and the value each had when it was reported.
	const values = new WeakMap();
	const typed = new Set();
	const typing = () => {
		for (const el of typed) {
			if (!el.isConnected || el.value === values.get(el)) continue;
			values.set(el, el.value);
			send({ kind: "write", id: mark("data-ui5g-target", el), elementId: el.id, value: el.value });
		}
		typed.clear();
	};

	const hold = (e) => {
		if (!live(e) || e.target.closest?.(editable)) return; // typing stays native
		e.preventDefault();
		e.stopImmediatePropagation();
		if (e.type !== "click") return;
		if (menu) menu.hidden = true;
		typing();
		send({ kind: "press", id: mark("data-ui5g-target", e.target), pressId: mark("data-ui5g-press", e.target.closest(hoverable) ?? e.target) });
	};
	for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "dblclick", "touchstart", "touchend"]) {
		document.addEventListener(type, hold, true);
	}
	document.addEventListener("focusin", (e) => {
		if (live(e) && /** @type {Element} */ (e.target).matches?.(editable) && !values.has(e.target)) {
			values.set(e.target, /** @type {HTMLInputElement} */ (e.target).value);
		}
	}, true);
	document.addEventListener("input", (e) => {
		// password fields are never recorded: no password in a feature file
		if (live(e) && /** @type {Element} */ (e.target).matches?.(editable) && /** @type {HTMLInputElement} */ (e.target).type !== "password") typed.add(e.target);
	}, true);
	document.addEventListener("change", (e) => { if (live(e) && /** @type {Element} */ (e.target).matches?.(editable)) typing(); }, true);
	document.addEventListener("keydown", (e) => {
		if (!live(e) || !["Enter", "Escape"].includes(e.key)) return;
		if (menu && !menu.hidden) { // closing the check menu, not a step
			menu.hidden = true;
			e.preventDefault();
			e.stopImmediatePropagation();
			return;
		}
		typing();
		send({ kind: "key", key: e.key });
	}, true);
	document.addEventListener("contextmenu", (e) => {
		if (!e.isTrusted || inOverlay(e)) return;
		e.preventDefault();
		e.stopImmediatePropagation();
		typing();
		send({ kind: "check", id: mark("data-ui5g-target", e.target), x: e.clientX, y: e.clientY });
	}, true);
	document.addEventListener("mouseover", (e) => {
		overlay();
		const control = !inOverlay(e) && /** @type {Element} */ (e.target).closest?.(hoverable);
		if (!box) return;
		box.hidden = !control;
		if (!control) return;
		const r = control.getBoundingClientRect();
		Object.assign(box.style, { left: `${r.left - 4}px`, top: `${r.top - 4}px`, width: `${r.width + 8}px`, height: `${r.height + 8}px` });
	}, true);
}

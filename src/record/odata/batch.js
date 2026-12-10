// OData $batch, V2 and V4: the requests of a batch and their responses, as pairs. Fiori elements
// and smart controls read almost everything through $batch, so this is how recorded data is seen.
// Multipart (V2, V4; change sets nested inside) and V4's JSON batch.

/**
 * @typedef {{ method: string, url: string, body: string | null, status: number, response: string | null }} Exchange
 */

const boundaryOf = (contentType) => /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType ?? "")?.slice(1).find(Boolean);

/** Splits "head\r\n\r\nbody" into the header lines and the body. */
function headAndBody(text) {
	const m = /\r?\n\r?\n/.exec(text);
	return m ? [text.slice(0, m.index), text.slice(m.index + m[0].length)] : [text, ""];
}

function headersOf(lines) {
	const headers = {};
	for (const line of lines.split(/\r?\n/)) {
		const colon = line.indexOf(":");
		if (colon > 0) headers[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim();
	}
	return headers;
}

/**
 * The parts of a multipart body, each with its headers and body; change sets keep their own parts.
 * @returns {{ headers: Record<string, string>, body: string, parts?: any[] }[]}
 */
export function parseMultipart(contentType, text) {
	const boundary = boundaryOf(contentType);
	if (!boundary || text == null) return [];
	const delimiter = `--${boundary}`;
	const parts = [];
	const chunks = text.split(delimiter).slice(1); // before the first delimiter: the preamble
	for (const chunk of chunks) {
		if (chunk.startsWith("--")) break; // the closing delimiter
		const [head, body] = headAndBody(chunk.replace(/^\r?\n/, ""));
		const headers = headersOf(head);
		const part = { headers, body: body.replace(/\r?\n$/, "") };
		if (/^multipart\/mixed/i.test(headers["content-type"] ?? "")) part.parts = parseMultipart(headers["content-type"], part.body);
		parts.push(part);
	}
	return parts;
}

/** An application/http part: "GET Set HTTP/1.1" or "HTTP/1.1 200 OK", its headers and body. */
function httpMessage(text) {
	const [head, body] = headAndBody(text.replace(/^\s+/, ""));
	const [first, ...rest] = head.split(/\r?\n/);
	return { first, headers: headersOf(rest.join("\n")), body: body.replace(/\s+$/, "") || null };
}

/** The requests (or responses) of a multipart batch, change sets flattened, each marked with its change set. */
function flatten(parts, changeset = null, out = []) {
	parts.forEach((part, i) => {
		if (part.parts) flatten(part.parts, `${changeset ?? ""}${i}`, out);
		else out.push({ ...httpMessage(part.body), changeset });
	});
	return out;
}

/**
 * The exchanges of one $batch: each request with its response. A change set that failed as a whole
 * answers once: its requests get that one response.
 * @param {{ contentType: string, body: string }} request
 * @param {{ contentType: string, body: string }} response
 * @returns {Exchange[]}
 */
export function pairBatch(request, response) {
	if (/^application\/json/i.test(request.contentType ?? "")) return pairJsonBatch(request.body, response.body);
	const requests = flatten(parseMultipart(request.contentType, request.body));
	const responses = flatten(parseMultipart(response.contentType, response.body));
	const exchanges = [];
	let r = 0;
	for (let q = 0; q < requests.length; q++) {
		const req = requests[q];
		const res = responses[r++];
		// a change set answered once (it failed): every request of it gets that response
		const sameSet = req.changeset === null ? 1 : requests.filter((x) => x.changeset === req.changeset).length;
		const answers = res?.changeset == null ? 1 : responses.filter((x) => x.changeset === res.changeset).length;
		if (sameSet > 1 && answers === 1) {
			for (let k = 0; k < sameSet; k++) exchanges.push(toExchange(requests[q + k], res));
			q += sameSet - 1;
		} else {
			exchanges.push(toExchange(req, res));
		}
	}
	return exchanges;
}

function toExchange(req, res) {
	const [method, url] = req.first.split(/\s+/);
	return { method, url, body: req.body, status: Number(res?.first.split(/\s+/)[1] ?? 0), response: res?.body ?? null };
}

/** V4 JSON batch: { requests: [{ id, method, url, body }] } and { responses: [{ id, status, body }] }. */
function pairJsonBatch(requestText, responseText) {
	let requests, responses;
	try {
		requests = JSON.parse(requestText).requests ?? [];
		responses = JSON.parse(responseText).responses ?? [];
	} catch {
		return [];
	}
	const byId = new Map(responses.map((r) => [String(r.id), r]));
	return requests.map((q, i) => {
		const r = byId.get(String(q.id)) ?? responses[i];
		return {
			method: q.method, url: q.url, body: q.body == null ? null : JSON.stringify(q.body),
			status: Number(r?.status ?? 0),
			response: r?.body == null ? null : typeof r.body === "string" ? r.body : JSON.stringify(r.body)
		};
	});
}

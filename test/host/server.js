// Static server for the sample host page. resources/ and test-resources/ are proxied
// to the OpenUI5 SDK and cached on disk (.ui5-cache/), so repeated and CI runs are fast.
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

export const UI5_VERSION = process.env.UI5_VERSION || "1.154.0";
const CDN = `https://sdk.openui5.org/${UI5_VERSION}/`;
const root = fileURLToPath(new URL(".", import.meta.url));
const cacheDir = process.env.UI5_CACHE_DIR
	? `${process.env.UI5_CACHE_DIR}/${UI5_VERSION}/`
	: fileURLToPath(new URL(`../../.ui5-cache/${UI5_VERSION}/`, import.meta.url));
const port = Number(process.env.PORT || 8765);
const types = {
	".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".xml": "application/xml",
	".css": "text/css", ".properties": "text/plain;charset=ISO-8859-1", ".svg": "image/svg+xml",
	".png": "image/png", ".jpg": "image/jpeg", ".gif": "image/gif", ".woff2": "font/woff2", ".woff": "font/woff"
};
const inflight = new Map();

async function fromCdn(path) {
	const file = join(cacheDir, path.replace(/\$/g, "_"));
	try {
		return { status: 200, body: await readFile(file) };
	} catch { /* not cached yet */ }
	if (!inflight.has(path)) {
		inflight.set(path, (async () => {
			const res = await fetch(CDN + path);
			const body = Buffer.from(await res.arrayBuffer());
			if (res.ok) {
				await mkdir(dirname(file), { recursive: true });
				await writeFile(file, body);
			}
			return { status: res.status, body };
		})().finally(() => inflight.delete(path)));
	}
	return inflight.get(path);
}

async function text(req) {
	const parts = [];
	for await (const part of req) parts.push(part);
	return Buffer.concat(parts).toString();
}

createServer(async (req, res) => {
	const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^([/\\])+/, "");
	const type = types[extname(path)] || "application/octet-stream";
	try {
		if (/^(test-)?resources\//.test(path)) {
			const { status, body } = await fromCdn(path);
			// UI5 files of a fixed version never change: let the browser keep them
			const cache = status === 200 ? { "cache-control": "public, max-age=31536000, immutable" } : {};
			res.writeHead(status, { "content-type": type, ...cache }).end(body);
			return;
		}
		// a system with a sign-in page, as S/4HANA: the fixtures under system/, for whoever the page let in
		const signedIn = /signed-in=([^;]+)/.exec(req.headers.cookie ?? "")?.[1];
		if (path === "sign-in") {
			const form = new URLSearchParams(req.method === "POST" ? await text(req) : new URL(req.url, "http://x").search);
			if (form.get("password") === "secret") {
				res.writeHead(303, { location: form.get("target"), "set-cookie": `signed-in=${form.get("user")}; Path=/` }).end();
				return;
			}
			res.writeHead(200, { "content-type": "text/html" }).end(`<title>Sign In</title><form method="post">
				<input type="hidden" name="target" value="${form.get("target")}">
				<label>User <input name="user"></label> <label>Password <input name="password" type="password"></label>
				<button>Continue</button></form>
				<script>document.forms[0].action = location.pathname + location.hash; // the #hash goes along</script>`);
			return;
		}
		if (path.startsWith("system/")) {
			if (!signedIn) {
				res.writeHead(302, { location: `/sign-in?target=${encodeURIComponent(req.url)}` }).end();
				return;
			}
			res.writeHead(200, { "content-type": type }).end(await readFile(join(root, path.replace(/^system/, "fixtures"))));
			return;
		}
		if (path === "api/whoami") {
			// the user of the sign-in page, else of a basic-auth login, for the login step's tests
			const auth = req.headers.authorization ?? "";
			const user = signedIn ?? (auth.startsWith("Basic ") ? Buffer.from(auth.slice(6), "base64").toString().split(":")[0] : "nobody");
			res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ user }));
			return;
		}
		const body = await readFile(join(root, path || "sample.html"));
		res.writeHead(200, { "content-type": type }).end(body);
	} catch (e) {
		res.writeHead(e.code === "ENOENT" ? 404 : 502).end(String(e.message));
	}
}).listen(port, () => console.log(`sample host: http://localhost:${port}/sample.html?id=Button (UI5 ${UI5_VERSION})`));

// HTTP-seam harness: the real Express app from index.js on a loopback port,
// with @supabase/supabase-js and node-fetch replaced through require.cache.
const http = require("node:http");
const path = require("node:path");
const jwt = require("jsonwebtoken");

const SECRET = "test-secret-not-real-0000000000000000";
const API_KEY = "test-api-key";

Object.assign(process.env, {
	JWT_SECRET: SECRET,
	API_KEY,
	SUPABASE_URL: "http://127.0.0.1:1",
	SUPABASE_KEY: "x",
	EXTERNAL_AUTH_URL: "http://gateway.invalid/auth",
});

const mockModule = (request, exports) => {
	const resolved = require.resolve(request);
	require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
};

const state = {
	log: [],
	// Default: every query succeeds with no rows.
	responder: () => ({ data: [], error: null }),
	fetchImpl: async () => ({ json: async () => ({ success: false, message: "no gateway" }) }),
};

const builder = (table) => {
	const q = { table, ops: [] };
	state.log.push(q);
	const proxy = new Proxy({}, {
		get(_target, prop) {
			if (prop === "then") {
				const res = state.responder(q);
				return (ok, ko) =>
					(res && res.throw ? Promise.reject(res.throw) : Promise.resolve(res)).then(ok, ko);
			}
			return (...args) => {
				q.ops.push([prop, ...args]);
				return proxy;
			};
		},
	});
	return proxy;
};

const fakeClient = {
	from: builder,
	storage: {
		from: () => ({
			upload: async () => ({ error: null }),
			remove: async () => ({ error: null }),
			getPublicUrl: (p) => ({ data: { publicUrl: `https://x/motion24_bucket/${p}` } }),
		}),
	},
};

mockModule("@supabase/supabase-js", { createClient: () => fakeClient });
mockModule("node-fetch", (...args) => state.fetchImpl(...args));

const app = require(path.join(__dirname, "..", "..", "index.js"));

const realNow = Date.now;
const clock = {
	set: (iso) => {
		const t = new Date(iso).getTime();
		Date.now = () => t;
	},
	reset: () => {
		Date.now = realNow;
	},
};

const token = (payload) => jwt.sign(payload, SECRET);

const start = () =>
	new Promise((resolve) => {
		const server = http.createServer(app).listen(0, "127.0.0.1", () => {
			const base = `http://127.0.0.1:${server.address().port}`;
			const call = async (method, url, { bearer, key = API_KEY, body, headers = {} } = {}) => {
				const h = { "content-type": "application/json", ...headers };
				if (key) h["x-api-key"] = key;
				if (bearer) h.authorization = `Bearer ${bearer}`;
				const res = await fetch(base + url, {
					method,
					headers: h,
					body: body === undefined ? undefined : JSON.stringify(body),
				});
				const text = await res.text();
				let json = null;
				try {
					json = JSON.parse(text);
				} catch (_e) {
					/* non-JSON body */
				}
				return { status: res.status, json, headers: res.headers };
			};
			resolve({ call, close: () => server.close() });
		});
	});

module.exports = { app, state, clock, token, start, API_KEY };

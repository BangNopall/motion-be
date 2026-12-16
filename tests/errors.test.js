const assert = require("node:assert/strict");
const test = require("node:test");
const h = require("./support/harness");

const member = h.token({ nim: "111", isAdmin: false });
const admin = h.token({ nim: "222", isAdmin: true });

test("error responses", async (t) => {
	const server = await h.start();
	t.after(() => server.close());
	t.beforeEach(() => {
		h.state.responder = () => ({ data: [], error: null });
	});

	await t.test("is_admin answers 403 {isAdmin:false} when the model throws", { timeout: 5000 }, async () => {
		h.state.responder = () => ({ throw: new Error("db down") });
		const res = await server.call("GET", "/is_admin/111", { bearer: member });
		assert.equal(res.status, 403);
		assert.deepEqual(res.json, { status: "error", data: { isAdmin: false } });
	});

	const spyConsole = () => {
		const calls = { log: [], error: [] };
		const original = { log: console.log, error: console.error };
		console.log = (...a) => calls.log.push(a);
		console.error = (...a) => calls.error.push(a);
		return { calls, restore: () => Object.assign(console, original) };
	};

	await t.test("a Postgres error object is logged server-side and replaced by a generic message", async () => {
		const dbError = { code: "XX000", message: "relation secret_table exploded", details: "internal detail" };
		h.state.responder = () => ({ data: null, error: dbError });
		const spy = spyConsole();
		let res;
		try {
			res = await server.call("GET", "/kementerian", { bearer: member });
		} finally {
			spy.restore();
		}
		assert.equal(res.status, 500);
		assert.equal(res.json.status, "error");
		assert.equal(typeof res.json.message, "string");
		assert.doesNotMatch(JSON.stringify(res.json), /secret_table|internal detail/);
		assert.ok(spy.calls.error.some((args) => args.includes(dbError)));
	});

	await t.test("PGRST116 (no row) maps to 404", async () => {
		h.state.responder = () => ({ data: null, error: { code: "PGRST116", message: "0 rows" } });
		const res = await server.call("GET", "/proker/1", { bearer: member });
		assert.equal(res.status, 404);
		assert.equal(typeof res.json.message, "string");
	});

	const gateway = (body) => async () => ({ json: async () => body });

	await t.test("login: wrong credentials are 401 with the gateway message", async () => {
		h.state.fetchImpl = gateway({ success: false, message: "NIM atau password salah" });
		const res = await server.call("POST", "/users/login", { body: { nim: "111", password: "x", otp: "" } });
		assert.equal(res.status, 401);
		assert.equal(res.json.message, "NIM atau password salah");
	});

	await t.test("login: authenticated but not a BEM member is 403", async () => {
		h.state.fetchImpl = gateway({ success: true, data: { nim: "111" } });
		h.state.responder = () => ({ data: null, error: { code: "PGRST116", message: "0 rows" } });
		const res = await server.call("POST", "/users/login", { body: { nim: "111", password: "ok", otp: "" } });
		assert.equal(res.status, 403);
		assert.equal(res.json.message, "not bem member");
	});

	await t.test("login: unreachable gateway is 502", async () => {
		h.state.fetchImpl = async () => {
			throw new Error("connect ECONNREFUSED");
		};
		const spy = spyConsole();
		let res;
		try {
			res = await server.call("POST", "/users/login", { body: { nim: "111", password: "ok", otp: "" } });
		} finally {
			spy.restore();
		}
		assert.equal(res.status, 502);
		assert.equal(typeof res.json.message, "string");
	});

	await t.test("aspek lookup by an unknown column is 400", async () => {
		const res = await server.call("GET", "/aspek/password/x", { bearer: member });
		assert.equal(res.status, 400);
	});

	await t.test("unknown member is 404 on read and delete", async () => {
		h.state.responder = () => ({ data: null, error: { code: "PGRST116", message: "0 rows" } });
		assert.equal((await server.call("GET", "/users/999", { bearer: admin })).status, 404);
		assert.equal((await server.call("DELETE", "/users/999", { bearer: admin })).status, 404);
	});

	await t.test("adding a rapor never logs the request body", async () => {
		h.state.responder = (q) =>
			q.table === "motion24_rapor" ? { data: [{ id_rapor: 1 }], error: null } : { data: null, error: null };
		const spy = spyConsole();
		try {
			await server.call("POST", "/rapor", { bearer: admin, body: { nim: "111", rapor_ke: 1, hobi: "SENTINEL-BODY-TEXT" } });
		} finally {
			spy.restore();
		}
		assert.doesNotMatch(JSON.stringify([spy.calls.log, spy.calls.error]), /SENTINEL-BODY-TEXT/);
	});
});

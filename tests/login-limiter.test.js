const assert = require("node:assert/strict");
const test = require("node:test");
const h = require("./support/harness");

const MESSAGE = "Terlalu banyak percobaan login. Coba lagi nanti.";

test("login rate limiting", async (t) => {
	const server = await h.start();
	let gatewayCalls = 0;
	t.after(() => {
		server.close();
		h.clock.reset();
	});
	t.beforeEach(() => {
		gatewayCalls = 0;
		h.state.responder = (q) =>
			q.ops.some((op) => op[0] === "single")
				? { data: { nim: "x", nama: "N", kementerian: { id_kementerian: 5 }, motion24_admin: null }, error: null }
				: { data: [], error: null };
		h.state.fetchImpl = async (_url, opts) => {
			gatewayCalls++;
			const { nim, password } = JSON.parse(opts.body);
			return { json: async () => (password === "ok" ? { success: true, data: { nim } } : { success: false, message: "NIM atau password salah" }) };
		};
	});

	const login = (nim, password, ip) =>
		server.call("POST", "/users/login", {
			body: { nim, password, otp: "" },
			headers: ip ? { "x-forwarded-for": ip } : {},
		});

	await t.test("5 failed logins for one NIM block the 6th with 429, before the gateway is called", async () => {
		h.clock.set("2026-03-01T00:00:00Z");
		for (let i = 0; i < 5; i++) assert.equal((await login("1001", "bad", `10.0.0.${i}`)).status, 401);
		const blocked = await login("1001", "ok", "10.0.1.1");
		assert.equal(blocked.status, 429);
		assert.deepEqual(blocked.json, { status: "error", message: MESSAGE });
		assert.equal(gatewayCalls, 5);
		assert.equal((await login("1002", "ok", "10.0.1.2")).status, 200, "other NIMs are unaffected");
	});

	await t.test("the NIM block expires after 15 minutes", async () => {
		h.clock.set("2026-03-01T00:14:00Z");
		assert.equal((await login("1001", "ok", "10.0.2.1")).status, 429);
		h.clock.set("2026-03-01T00:16:00Z");
		assert.equal((await login("1001", "ok", "10.0.2.2")).status, 200);
	});

	await t.test("a successful login resets that NIM's failure count", async () => {
		h.clock.set("2026-03-02T00:00:00Z");
		for (let i = 0; i < 4; i++) await login("1003", "bad", `10.0.3.${i}`);
		assert.equal((await login("1003", "ok", "10.0.3.9")).status, 200);
		for (let i = 0; i < 4; i++) assert.equal((await login("1003", "bad", `10.0.4.${i}`)).status, 401);
	});

	await t.test("30 requests per IP per minute, the 31st is 429; req.ip follows X-Forwarded-For", async () => {
		h.clock.set("2026-03-03T00:00:00Z");
		for (let i = 0; i < 30; i++) assert.equal((await login(`20${i}`, "ok", "203.0.113.7")).status, 200);
		assert.equal((await login("2999", "ok", "203.0.113.7")).status, 429);
		assert.equal((await login("2998", "ok", "203.0.113.8")).status, 200, "another client IP is unaffected");
		h.clock.set("2026-03-03T00:01:01Z");
		assert.equal((await login("2999", "ok", "203.0.113.7")).status, 200);
	});
});

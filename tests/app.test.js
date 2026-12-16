const assert = require("node:assert/strict");
const test = require("node:test");
const h = require("./support/harness");

test("index.js exports the Express app without listening on import", async () => {
	assert.equal(typeof h.app.listen, "function");
	const server = await h.start();
	try {
		const res = await server.call("GET", "/nope");
		assert.equal(res.status, 404);
	} finally {
		server.close();
	}
});

test("responses carry security headers and hide x-powered-by", async () => {
	const server = await h.start();
	try {
		for (const res of [
			await server.call("GET", "/nope"),
			await server.call("GET", "/aspek", { key: null }),
		]) {
			assert.equal(res.headers.get("x-powered-by"), null);
			assert.equal(res.headers.get("x-content-type-options"), "nosniff");
			assert.equal(res.headers.get("referrer-policy"), "no-referrer");
			assert.equal(
				res.headers.get("strict-transport-security"),
				"max-age=63072000; includeSubDomains"
			);
			assert.equal(res.headers.get("access-control-allow-origin"), "*");
		}
	} finally {
		server.close();
	}
});

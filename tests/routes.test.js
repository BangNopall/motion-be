// Role x route matrix at the HTTP seam: every route in routers/ and index.js.
const assert = require("node:assert/strict");
const test = require("node:test");
const h = require("./support/harness");

const tokens = {
	member: h.token({ nim: "111", isAdmin: false }),
	otherMember: h.token({ nim: "333", isAdmin: false }),
	admin: h.token({ nim: "222", isAdmin: true }),
};

// access: public = x-api-key only, auth = any logged-in user, self = own :nim or admin, admin = admin only.
const ROUTES = [
	["GET", "/aspek", "auth"],
	["GET", "/aspek/1", "auth"],
	["GET", "/aspek/id_aspek/1", "auth"],
	["POST", "/aspek", "admin"],
	["PUT", "/aspek/1", "admin"],
	["DELETE", "/aspek/1", "admin"],
	["GET", "/bestStaff", "auth"],
	["GET", "/bestStaff/1", "auth"],
	["POST", "/bestStaff", "admin"],
	["PUT", "/bestStaff/1", "admin"],
	["DELETE", "/bestStaff/1", "admin"],
	["GET", "/jabatan", "auth"],
	["GET", "/jabatan/1", "auth"],
	["GET", "/jabatan/1/users", "admin"],
	["GET", "/jabatan/1/aspek", "auth"],
	["GET", "/kegiatan", "auth"],
	["GET", "/kegiatan/1", "auth"],
	["POST", "/kegiatan", "admin"],
	["PUT", "/kegiatan/1", "admin"],
	["DELETE", "/kegiatan/1", "admin"],
	["GET", "/kementerian", "auth"],
	["GET", "/kementerian/1", "auth"],
	["GET", "/kementerian/1/kegiatan", "auth"],
	["GET", "/kementerian/1/kegiatan/rapor/1", "auth"],
	["GET", "/kementerian/1/proker", "auth"],
	["GET", "/proker", "auth"],
	["GET", "/proker/1", "auth"],
	["GET", "/proker/1/pj_bem", "admin"],
	["GET", "/rapor", "admin"],
	["POST", "/rapor", "admin"],
	["PUT", "/rapor/1", "admin"],
	["DELETE", "/rapor/1", "admin"],
	["GET", "/users", "admin"],
	["GET", "/users/111", "admin"],
	["GET", "/users/kementerian/1/jabatan/1", "admin"],
	["GET", "/users/111/rapor", "self"],
	["GET", "/users/111/rapor/1", "self"],
	["GET", "/users/111/absensi/1", "self"],
	["POST", "/users", "admin"],
	["POST", "/users/login", "public"],
	["PUT", "/users/111", "admin"],
	["DELETE", "/users/111", "admin"],
	["GET", "/is_admin/111", "self"],
];

const bodyFor = (method, path) => {
	if (path === "/users/login") return { nim: "111", password: "ok", otp: "" };
	if (method === "POST" || method === "PUT") return { nim: "111", nama: "N", rapor_ke: 1, phase: 1, id_kementerian: 1, kegiatan: "k", tanggal: "2026-01-02", aspek: "a", id_jabatan: 1 };
	return undefined;
};

const respond = (q) => {
	const has = (m) => q.ops.some((op) => op[0] === m);
	if (q.table === "motion24_rapor" && has("insert")) return { data: [{ id_rapor: 1 }], error: null };
	if (q.table === "motion24_rapor" && has("single")) return { data: { id_rapor: 1, nim: "111", rapor_ke: 1 }, error: null };
	if (q.table === "motion24_anggotaBEM") {
		if (has("single")) {
			return { data: { nim: "111", nama: "N", id_jabatan: 1, foto: "", absensi: [], kementerian: { id_kementerian: 5, singkatan: "X" }, motion24_admin: null }, error: null };
		}
		return { data: [{ id_kementerian: 10, motion24_admin: null }], error: null };
	}
	if (has("single")) return { data: {}, error: null };
	return { data: [], error: null };
};

test("role x route matrix", async (t) => {
	const server = await h.start();
	t.after(() => server.close());
	t.beforeEach(() => {
		h.state.responder = respond;
		h.state.fetchImpl = async (_url, opts) => ({
			json: async () => ({ success: true, data: { nim: JSON.parse(opts.body).nim } }),
		});
	});

	const expectStatus = async (method, path, bearer, expected) => {
		const res = await server.call(method, path, { bearer, body: bodyFor(method, path) });
		assert.equal(res.status, expected, `${method} ${path} as ${bearer ? "token" : "anonymous"}`);
	};

	for (const [method, path, access] of ROUTES) {
		await t.test(`${method} ${path} (${access})`, async () => {
			const none = access === "public" ? 200 : 401;
			await expectStatus(method, path, undefined, none);
			await expectStatus(method, path, tokens.member, access === "admin" ? 403 : 200);
			await expectStatus(method, path, tokens.otherMember, access === "admin" || access === "self" ? 403 : 200);
			await expectStatus(method, path, tokens.admin, access === "public" ? 200 : 200);
		});
	}

	await t.test("every route needs the x-api-key header, even public ones", async () => {
		for (const [method, path] of [["GET", "/aspek"], ["POST", "/users/login"]]) {
			const res = await server.call(method, path, { key: null, bearer: tokens.admin, body: bodyFor(method, path) });
			assert.equal(res.status, 401);
		}
	});

	await t.test("unknown paths are 404", async () => {
		assert.equal((await server.call("GET", "/nope", { bearer: tokens.admin })).status, 404);
	});
});

// SEC-015: only IRE (kementerian 10) is admin by ministry; Talent Growth (2) is not.
test("is_admin: IRE (kementerian 10) is admin, Talent Growth (2) is not", async (t) => {
	const server = await h.start();
	t.after(() => server.close());
	for (const [idKementerian, expected] of [[10, 200], [2, 403]]) {
		h.state.responder = () => ({ data: [{ id_kementerian: idKementerian, motion24_admin: null }], error: null });
		const res = await server.call("GET", "/is_admin/111", { bearer: tokens.member });
		assert.equal(res.status, expected, `kementerian ${idKementerian}`);
	}
});

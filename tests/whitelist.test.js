const assert = require("node:assert/strict");
const test = require("node:test");
const h = require("./support/harness");

const admin = h.token({ nim: "222", isAdmin: true });

// Fields an attacker might add on top of the legitimate ones.
const EXTRA = { id: 999, id_aspek: 999, id_kegiatan: 999, created_at: "2000-01-01", is_admin: true, foto: "https://evil/x.png" };

test("writable fields are whitelisted", async (t) => {
	const server = await h.start();
	t.after(() => server.close());
	t.beforeEach(() => {
		h.state.log.length = 0;
		h.state.responder = (q) =>
			q.ops.some((op) => op[0] === "single")
				? { data: { nama: "N", foto: "", kementerian: { singkatan: "X" } }, error: null }
				: { data: [], error: null };
	});

	const payloadOf = (table, method) => {
		const query = h.state.log.find((q) => q.table === table && q.ops.some((op) => op[0] === method));
		return query.ops.find((op) => op[0] === method)[1];
	};

	await t.test("kegiatan insert and update keep kegiatan, tanggal, id_kementerian", async () => {
		const body = { kegiatan: "k", tanggal: "2026-01-02", id_kementerian: 1, ...EXTRA };
		await server.call("POST", "/kegiatan", { bearer: admin, body });
		assert.deepEqual(payloadOf("motion24_kegiatan", "insert"), { kegiatan: "k", tanggal: "2026-01-02", id_kementerian: 1 });
		h.state.log.length = 0;
		await server.call("PUT", "/kegiatan/1", { bearer: admin, body });
		assert.deepEqual(payloadOf("motion24_kegiatan", "update"), { kegiatan: "k", tanggal: "2026-01-02", id_kementerian: 1 });
	});

	await t.test("bestStaff insert and update keep phase, nim, id_kementerian", async () => {
		const body = { phase: 3, nim: "111", id_kementerian: 2, ...EXTRA };
		await server.call("POST", "/bestStaff", { bearer: admin, body });
		assert.deepEqual(payloadOf("motion24_bestStaff", "insert"), { phase: 3, nim: "111", id_kementerian: 2 });
		h.state.log.length = 0;
		await server.call("PUT", "/bestStaff/1", { bearer: admin, body });
		assert.deepEqual(payloadOf("motion24_bestStaff", "update"), { phase: 3, nim: "111", id_kementerian: 2 });
	});

	await t.test("aspek insert and update keep aspek, indikator, id_jabatan", async () => {
		const body = { aspek: "a", indikator: "i", id_jabatan: 1, ...EXTRA };
		await server.call("POST", "/aspek", { bearer: admin, body });
		assert.deepEqual(payloadOf("motion24_aspek", "insert"), { aspek: "a", indikator: "i", id_jabatan: 1 });
		h.state.log.length = 0;
		await server.call("PUT", "/aspek/1", { bearer: admin, body });
		assert.deepEqual(payloadOf("motion24_aspek", "update"), { aspek: "a", indikator: "i", id_jabatan: 1 });
	});

	await t.test("user create keeps nim, nama, id_jabatan, id_kementerian and never takes foto from the body", async () => {
		const body = { nim: "111", nama: "N", id_jabatan: 1, id_kementerian: 2, id_proker: "[]", ...EXTRA };
		await server.call("POST", "/users", { bearer: admin, body });
		assert.deepEqual(payloadOf("motion24_anggotaBEM", "insert"), { nim: "111", nama: "N", id_jabatan: 1, id_kementerian: 2, foto: "" });
	});

	await t.test("user update keeps nama, id_jabatan, id_kementerian only (no nim, no foto)", async () => {
		const body = { nim: "evil", nama: "N", id_jabatan: 1, id_kementerian: 2, ...EXTRA };
		await server.call("PUT", "/users/111", { bearer: admin, body });
		assert.deepEqual(payloadOf("motion24_anggotaBEM", "update"), { nama: "N", id_jabatan: 1, id_kementerian: 2 });
	});
});

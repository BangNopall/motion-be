const assert = require("node:assert/strict");
const test = require("node:test");
const h = require("./support/harness");

const member = h.token({ nim: "111", isAdmin: false });
const admin = h.token({ nim: "222", isAdmin: true });

const BEST_STAFF_ROWS = [1, 2, 3, 4].map((phase) => ({ id: phase, phase, nim: "111" }));

const respondWith = ({ jabatan = 1 } = {}) => (q) => {
	if (q.table === "motion24_bestStaff") {
		const phase = q.ops.find((o) => o[0] === "eq" && o[1] === "phase")?.[2];
		return { data: phase ? BEST_STAFF_ROWS.filter((r) => String(r.phase) === String(phase)) : BEST_STAFF_ROWS, error: null };
	}
	if (q.table === "motion24_anggotaBEM") return { data: { id_jabatan: jabatan }, error: null };
	if (q.table === "motion24_rapor") return { data: { id_rapor: 1, nim: "111", rapor_ke: 3 }, error: null };
	return { data: [], error: null };
};

const BEFORE_PHASE_3 = "2026-11-23T11:59:00Z"; // 18:59 WIB
const AFTER_PHASE_3 = "2026-11-23T12:31:00Z"; // 19:31 WIB
const BEFORE_PHASE_4 = "2026-12-17T11:44:00Z";
const AFTER_PHASE_4 = "2026-12-17T11:46:00Z";

test("release gates", async (t) => {
	const server = await h.start();
	t.after(() => {
		server.close();
		h.clock.reset();
	});
	t.beforeEach(() => {
		h.state.responder = respondWith();
		h.clock.reset();
	});

	await t.test("GET /bestStaff/:phase is 403 for a member before that phase is released", async () => {
		h.clock.set(BEFORE_PHASE_3);
		const res = await server.call("GET", "/bestStaff/3", { bearer: member });
		assert.equal(res.status, 403);
		assert.equal(res.json.status, "error");
		assert.match(res.json.message, /belum dirilis/i);
		h.clock.set(BEFORE_PHASE_4);
		assert.equal((await server.call("GET", "/bestStaff/4", { bearer: member })).status, 403);
	});

	await t.test("GET /bestStaff/:phase is 200 for a member after release, and phases 1-2 are always open", async () => {
		h.clock.set(AFTER_PHASE_3);
		assert.equal((await server.call("GET", "/bestStaff/3", { bearer: member })).status, 200);
		assert.equal((await server.call("GET", "/bestStaff/2", { bearer: member })).status, 200);
		h.clock.set(AFTER_PHASE_4);
		assert.equal((await server.call("GET", "/bestStaff/4", { bearer: member })).status, 200);
	});

	await t.test("admins bypass the bestStaff gate", async () => {
		h.clock.set("2026-01-01T00:00:00Z");
		assert.equal((await server.call("GET", "/bestStaff/4", { bearer: admin })).status, 200);
	});

	await t.test("GET /bestStaff omits unreleased phases for members even when an admin filled the cache", async () => {
		h.clock.set(BEFORE_PHASE_3);
		const asAdmin = await server.call("GET", "/bestStaff", { bearer: admin });
		assert.deepEqual(asAdmin.json.data.map((r) => r.phase), [1, 2, 3, 4]);
		const asMember = await server.call("GET", "/bestStaff", { bearer: member });
		assert.deepEqual(asMember.json.data.map((r) => r.phase), [1, 2]);
		h.clock.set(AFTER_PHASE_3);
		const later = await server.call("GET", "/bestStaff", { bearer: member });
		assert.deepEqual(later.json.data.map((r) => r.phase), [1, 2, 3]);
	});

	await t.test("turn 3 rapor is 403 for a member before 2026-11-23 19:30 WIB, 200 after", async () => {
		h.clock.set(BEFORE_PHASE_3);
		const before = await server.call("GET", "/users/111/rapor/3", { bearer: member });
		assert.equal(before.status, 403);
		assert.match(before.json.message, /belum dirilis/i);
		h.clock.set(AFTER_PHASE_3);
		assert.equal((await server.call("GET", "/users/111/rapor/3", { bearer: member })).status, 200);
	});

	await t.test("turns 1 and 2 are not gated", async () => {
		h.clock.set("2026-06-01T00:00:00Z");
		assert.equal((await server.call("GET", "/users/111/rapor/1", { bearer: member })).status, 200);
		assert.equal((await server.call("GET", "/users/111/rapor/2", { bearer: member })).status, 200);
	});

	await t.test("junior staff (jabatan 10) farewell rapor is gated until 2026-12-17 18:45 WIB, any turn", async () => {
		h.state.responder = respondWith({ jabatan: 10 });
		h.clock.set(BEFORE_PHASE_4);
		assert.equal((await server.call("GET", "/users/111/rapor/1", { bearer: member })).status, 403);
		h.clock.set(AFTER_PHASE_4);
		assert.equal((await server.call("GET", "/users/111/rapor/1", { bearer: member })).status, 200);
	});

	await t.test("admins bypass the rapor gate", async () => {
		h.clock.set("2026-01-01T00:00:00Z");
		assert.equal((await server.call("GET", "/users/111/rapor/3", { bearer: admin })).status, 200);
	});

	await t.test("GET /users/:nim/rapor omits unreleased rapor rows for members, same rules as the per-turn route", async () => {
		const rows = [1, 2, 3].map((rapor_ke) => ({ id_rapor: rapor_ke, nim: "111", rapor_ke }));
		const respond = (jabatan) => (q) =>
			q.table === "motion24_rapor" ? { data: rows, error: null } : { data: { id_jabatan: jabatan }, error: null };
		const turns = async (bearer) =>
			(await server.call("GET", "/users/111/rapor", { bearer })).json.data.map((r) => r.rapor_ke);

		h.state.responder = respond(1);
		h.clock.set(BEFORE_PHASE_3);
		assert.deepEqual(await turns(member), [1, 2]);
		assert.deepEqual(await turns(admin), [1, 2, 3]);
		h.clock.set(AFTER_PHASE_3);
		assert.deepEqual(await turns(member), [1, 2, 3]);

		h.state.responder = respond(10);
		h.clock.set(BEFORE_PHASE_4);
		assert.deepEqual(await turns(member), []);
		h.clock.set(AFTER_PHASE_4);
		assert.deepEqual(await turns(member), [1, 2, 3]);
	});
});

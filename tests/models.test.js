const assert = require("node:assert/strict");
const test = require("node:test");

const loadWithMocks = (modulePath, mocks) => {
	const resolvedModule = require.resolve(modulePath);
	delete require.cache[resolvedModule];

	const originals = new Map();
	for (const [request, value] of Object.entries(mocks)) {
		const resolved = require.resolve(request);
		originals.set(resolved, require.cache[resolved]);
		require.cache[resolved] = {
			id: resolved,
			filename: resolved,
			loaded: true,
			exports: value,
		};
	}

	const module = require(modulePath);

	return {
		module,
		restore: () => {
			delete require.cache[resolvedModule];
			for (const [resolved, original] of originals) {
				if (original) {
					require.cache[resolved] = original;
				} else {
					delete require.cache[resolved];
				}
			}
		},
	};
};

test("attendance helpers normalize legacy values and calculate commitment score", () => {
	const {
		calculateCommitmentScore,
		normalizeAttendanceStatus,
	} = require("../constants/attendance");

	assert.equal(normalizeAttendanceStatus(true), "hadir");
	assert.equal(normalizeAttendanceStatus(false), "alpha");
	assert.equal(normalizeAttendanceStatus("Surat Sakit"), "surat_sakit");
	assert.equal(normalizeAttendanceStatus("surat_sakit"), "surat_sakit");

	assert.equal(
		calculateCommitmentScore([
			{ status: "hadir" },
			{ status: "surat_sakit" },
			{ status: "sakit" },
			{ status: "izin" },
			{ status: "alpha" },
		]),
		84
	);
});

test("login rejects unsuccessful upstream auth responses", async () => {
	const fetch = async () => ({
		json: async () => ({ message: "invalid credentials" }),
	});
	const supabase = {
		from() {
			throw new Error("Supabase should not be queried after failed auth");
		},
	};
	const { module: user, restore } = loadWithMocks("../models/user.model", {
		"../constants/config": supabase,
		"node-fetch": fetch,
	});

	try {
		const result = await user.login({ nim: "123", password: "wrong" });

		assert.equal(result.status, "err");
		assert.equal(result.msg, "invalid credentials");
	} finally {
		restore();
	}
});

test("login returns Supabase query errors", async () => {
	const fetch = async () => ({
		json: async () => ({
			message: "successfully logged in",
			data: { nim: "123", prodi: "Teknik Informatika" },
			token: "external-token",
		}),
	});
	const supabaseError = new Error("database unavailable");
	const supabase = {
		from() {
			return {
				select() {
					return this;
				},
				eq() {
					return this;
				},
				async single() {
					return { data: null, error: supabaseError };
				},
			};
		},
	};
	const { module: user, restore } = loadWithMocks("../models/user.model", {
		"../constants/config": supabase,
		"node-fetch": fetch,
	});

	try {
		const result = await user.login({ nim: "123", password: "secret" });

		assert.equal(result.status, "err");
		// An Error object serializes to {} and breaks the login page, so send text.
		assert.equal(typeof result.msg, "string");
	} finally {
		restore();
	}
});

test("login accepts successful upstream auth responses without legacy message", async () => {
	let sentBody;
	const fetch = async (url, options) => {
		sentBody = JSON.parse(options.body);
		return {
			json: async () => ({
				success: true,
				data: { nim: "123", prodi: "Teknik Informatika", token: "nested-token" },
			}),
		};
	};
	const supabase = {
		from() {
			return {
				select() {
					return this;
				},
				eq() {
					return this;
				},
				async single() {
					return {
						data: {
							nim: "123",
							nama: "Anggota Test",
							jabatan: { id_jabatan: 1, jabatan: "Staff" },
							kementerian: { id_kementerian: 1, kementerian: "Test" },
						},
						error: null,
					};
				},
			};
		},
	};
	const { module: user, restore } = loadWithMocks("../models/user.model", {
		"../constants/config": supabase,
		"../constants/jwt": {
			generateToken(payload) {
				assert.deepEqual(payload, { nim: "123", isAdmin: false });
				return "backend-token";
			},
		},
		"node-fetch": fetch,
	});

	try {
		const result = await user.login({ nim: "123", password: "secret" });

		assert.equal(result.status, "ok");
		assert.equal(result.data.token, "backend-token");
		assert.equal("externalToken" in result.data, false);
		assert.equal(result.data.isAdmin, false);
		assert.equal(result.data.prodi, "Teknik Informatika");
		assert.equal(result.data.nim, "123");
		assert.deepEqual(sentBody, { nim: "123", password: "secret", otp: "" });
	} finally {
		restore();
	}
});

test("login returns not bem member when Supabase finds no matching user", async () => {
	const fetch = async () => ({
		json: async () => ({
			success: true,
			data: { nim: "245150307111006", prodi: "Teknik Komputer" },
			token: "external-token",
		}),
	});
	const supabase = {
		from() {
			return {
				select() {
					return this;
				},
				eq() {
					return this;
				},
				async single() {
					return {
						data: null,
						error: {
							code: "PGRST116",
							message: "Cannot coerce the result to a single JSON object",
							details: "The result contains 0 rows",
						},
					};
				},
			};
		},
	};
	const { module: user, restore } = loadWithMocks("../models/user.model", {
		"../constants/config": supabase,
		"node-fetch": fetch,
	});

	try {
		const result = await user.login({ nim: "245150307111006", password: "secret" });

		assert.equal(result.status, "err");
		assert.equal(result.msg, "not bem member");
	} finally {
		restore();
	}
});

test("login returns a fallback message when upstream auth omits error text", async () => {
	const fetch = async () => ({
		json: async () => ({ success: false }),
	});
	const supabase = {
		from() {
			throw new Error("Supabase should not be queried after failed auth");
		},
	};
	const { module: user, restore } = loadWithMocks("../models/user.model", {
		"../constants/config": supabase,
		"node-fetch": fetch,
	});

	try {
		const result = await user.login({ nim: "123", password: "wrong" });

		assert.equal(result.status, "err");
		assert.equal(result.msg, "login failed");
	} finally {
		restore();
	}
});

test("getRaporByTurnNim selects detailAspek deskripsi", async () => {
	let selectedColumns = "";
	const supabase = {
		from(table) {
			assert.equal(table, "motion24_rapor");
			return {
				select(columns) {
					selectedColumns = columns;
					return this;
				},
				eq() {
					return this;
				},
				order() {
					return this;
				},
				async single() {
					return { data: { id_rapor: 1 }, error: null };
				},
			};
		},
	};
	const { module: user, restore } = loadWithMocks("../models/user.model", {
		"../constants/config": supabase,
		"node-fetch": async () => ({ json: async () => ({}) }),
	});

	try {
		const result = await user.getRaporByTurnNim({ nim: "123", turn: "1" });

		assert.equal(result.status, "ok");
		assert.match(
			selectedColumns,
			/sub_aspek:motion24_detailAspek\([^)]*deskripsi/
		);
	} finally {
		restore();
	}
});

test("best staff queries use phase instead of month", async () => {
	const calls = [];
	const query = {
		select(columns) {
			calls.push(["select", columns]);
			return this;
		},
		eq(column, value) {
			calls.push(["eq", column, value]);
			return this;
		},
		order(column, options) {
			calls.push(["order", column, options]);
			return this;
		},
		then(resolve) {
			resolve({ data: [], error: null });
		},
	};
	const supabase = {
		from(table) {
			calls.push(["from", table]);
			return query;
		},
	};
	const { module: bestStaff, restore } = loadWithMocks("../models/bestStaff.model", {
		"../constants/config": supabase,
	});

	try {
		await bestStaff.getAllBestStaff();
		await bestStaff.getBestStaffByPhase({ phase: "2" });

		const selectedColumns = calls
			.filter(([method]) => method === "select")
			.map(([, columns]) => columns);

		assert.equal(calls[0][1], "motion24_bestStaff");
		assert.ok(selectedColumns.every((columns) => columns.includes("phase")));
		assert.ok(selectedColumns.every((columns) => !columns.includes("month")));
		assert.ok(
			calls.some(
				([method, column, value]) =>
					method === "eq" && column === "phase" && value === "2"
			)
		);
		assert.ok(
			calls.some(
				([method, column]) => method === "order" && column === "phase"
			)
		);
	} finally {
		restore();
	}
});

test("updateUser replaces an uploaded photo and stores the new public URL", async () => {
	const calls = [];
	const uploadedFile = {
		buffer: Buffer.from("new-photo"),
		mimetype: "image/webp",
		size: 9,
	};
	const supabase = {
		from(table) {
			const query = {
				table,
				select(columns) {
					calls.push({ table, action: "select", columns });
					return this;
				},
				update(payload) {
					calls.push({ table, action: "update", payload });
					return this;
				},
				eq(column, value) {
					calls.push({ table, action: "eq", column, value });
					return this;
				},
				single() {
					return {
						data: {
							nama: "Budi",
							foto: "https://example.test/storage/OLD/Budi",
							kementerian: { singkatan: "OLD" },
						},
						error: null,
					};
				},
				then(resolve) {
					resolve({ error: null, data: [] });
				},
			};
			return query;
		},
		storage: {
			from(bucket) {
				return {
					async upload(path, buffer, options) {
						calls.push({ bucket, action: "upload", path, buffer, options });
						return { error: null };
					},
					getPublicUrl(path) {
						calls.push({ bucket, action: "getPublicUrl", path });
						return { data: { publicUrl: `https://example.test/storage/${path}` } };
					},
					async remove(paths) {
						calls.push({ bucket, action: "remove", paths });
						return { data: paths.map((name) => ({ name })), error: null };
					},
				};
			},
		},
	};
	const { module: user, restore } = loadWithMocks("../models/user.model", {
		"../constants/config": supabase,
		"node-fetch": async () => ({ json: async () => ({}) }),
	});

	try {
		const result = await user.updateUser(
			{ nama: "Budi Baru" },
			{ nim: "123" },
			uploadedFile
		);

		assert.equal(result.status, "ok");
		assert.deepEqual(
			calls.find((call) => call.action === "upload"),
			{
				bucket: "motion24_bucket",
				action: "upload",
				path: "OLD/Budi Baru",
				buffer: uploadedFile.buffer,
				options: {
					cacheControl: "3600",
					contentType: "image/webp",
					upsert: true,
				},
			}
		);
		assert.deepEqual(
			calls.find((call) => call.action === "remove"),
			{
				bucket: "motion24_bucket",
				action: "remove",
				paths: ["OLD/Budi"],
			}
		);
		assert.deepEqual(
			calls.find(
				(call) => call.table === "motion24_anggotaBEM" && call.action === "update"
			).payload,
			{
				nama: "Budi Baru",
				foto: "https://example.test/storage/OLD/Budi Baru",
			}
		);
	} finally {
		restore();
	}
});

test("editRapor stores nilai rows with the route rapor id", async () => {
	const writes = [];
	const supabase = {
		from(table) {
			const query = {
				table,
				update(payload) {
					writes.push({ table, action: "update", payload });
					return this;
				},
				delete() {
					writes.push({ table, action: "delete" });
					return this;
				},
				upsert(payload) {
					writes.push({ table, action: "upsert", payload });
					return this;
				},
				eq() {
					return this;
				},
				not() {
					return this;
				},
				then(resolve) {
					resolve({ error: null });
				},
			};
			return query;
		},
	};
	const { module: rapor, restore } = loadWithMocks("../models/rapor.model", {
		"../constants/config": supabase,
	});

	try {
		const result = await rapor.editRapor(
			{ id: 42 },
			{
				rapor_ke: 1,
				hobi: "Membaca",
				kesimpulan_diri: "Baik",
				feedback_c_level: "Perlu lebih aktif memberi insight ke anggota IRE",
				keterangan_absen: "-",
				motivasi: "Semangat",
				nim: "123",
				nilai: [{ id_subaspek: 7, nilai: 90 }],
			}
		);

		assert.equal(result.status, "ok");
		assert.deepEqual(
			writes.find((write) => write.table === "motion24_rapor" && write.action === "update")
				.payload,
			{
				rapor_ke: 1,
				hobi: "Membaca",
				kesimpulan_diri: "Baik",
				feedback_c_level: "Perlu lebih aktif memberi insight ke anggota IRE",
				keterangan_absen: "-",
				motivasi: "Semangat",
				nim: "123",
			}
		);
		assert.deepEqual(
			writes.find((write) => write.table === "motion24_nilai" && write.action === "upsert")
				.payload,
			[{ id_rapor: 42, id_subaspek: 7, nilai: 90 }]
		);
	} finally {
		restore();
	}
});

test("addRapor stores child rows with the inserted rapor id", async () => {
	const writes = [];
	const supabase = {
		from(table) {
			const query = {
				table,
				insert(payload) {
					writes.push({ table, action: "insert", payload });
					return this;
				},
				select() {
					return this;
				},
				upsert(payload) {
					writes.push({ table, action: "upsert", payload });
					return this;
				},
				then(resolve) {
					if (table === "motion24_rapor") {
						resolve({ data: [{ id_rapor: 99 }], error: null });
						return;
					}
					resolve({ error: null });
				},
			};
			return query;
		},
	};
	const { module: rapor, restore } = loadWithMocks("../models/rapor.model", {
		"../constants/config": supabase,
	});

	try {
		const result = await rapor.addRapor({
			rapor_ke: 1,
			hobi: "Membaca",
			kesimpulan_diri: "Baik",
			feedback_c_level: "Sudah mulai konsisten memantik refleksi tim",
			keterangan_absen: "-",
			motivasi: "Semangat",
			nim: "123",
			nilai: [{ id_subaspek: 7, nilai: 90 }],
		});

		assert.equal(result.status, "ok");
		assert.deepEqual(
			writes.find((write) => write.table === "motion24_rapor" && write.action === "insert")
				.payload,
			{
				rapor_ke: 1,
				hobi: "Membaca",
				kesimpulan_diri: "Baik",
				feedback_c_level: "Sudah mulai konsisten memantik refleksi tim",
				keterangan_absen: "-",
				motivasi: "Semangat",
				nim: "123",
			}
		);
		assert.deepEqual(
			writes.find((write) => write.table === "motion24_nilai" && write.action === "upsert")
				.payload,
			[{ id_rapor: 99, id_subaspek: 7, nilai: 90 }]
		);
	} finally {
		restore();
	}
});

test("addRapor stores normalized attendance status labels", async () => {
	const writes = [];
	const supabase = {
		from(table) {
			const query = {
				table,
				insert(payload) {
					writes.push({ table, action: "insert", payload });
					return this;
				},
				select() {
					return this;
				},
				upsert(payload) {
					writes.push({ table, action: "upsert", payload });
					return this;
				},
				then(resolve) {
					if (table === "motion24_rapor") {
						resolve({ data: [{ id_rapor: 99 }], error: null });
						return;
					}
					resolve({ error: null });
				},
			};
			return query;
		},
	};
	const { module: rapor, restore } = loadWithMocks("../models/rapor.model", {
		"../constants/config": supabase,
	});

	try {
		const result = await rapor.addRapor({
			rapor_ke: 1,
			hobi: "Membaca",
			motivasi: "Semangat",
			nim: "123",
			kehadiran: [
				{ id_kegiatan: 1, status: true },
				{ id_kegiatan: 2, status: "Surat Sakit" },
				{ id_kegiatan: 3, status: "Alpha" },
			],
		});

		assert.equal(result.status, "ok");
		assert.deepEqual(
			writes.find(
				(write) => write.table === "motion24_absensi" && write.action === "upsert"
			).payload,
			[
				{ id_kegiatan: 1, nim: "123", status: "hadir" },
				{ id_kegiatan: 2, nim: "123", status: "surat_sakit" },
				{ id_kegiatan: 3, nim: "123", status: "alpha" },
			]
		);
	} finally {
		restore();
	}
});

test("deleteRapor returns Supabase delete errors", async () => {
	const deleteError = new Error("delete failed");
	const supabase = {
		from(table) {
			return {
				select() {
					return this;
				},
				delete() {
					return this;
				},
				eq() {
					return this;
				},
				gte() {
					return this;
				},
				lte() {
					return this;
				},
				in() {
					return this;
				},
				single() {
					return { data: { nim: "123", rapor_ke: 1 }, error: null };
				},
				async match() {
					return { error: deleteError };
				},
				then(resolve) {
					if (table === "motion24_kegiatan") {
						resolve({ data: [{ id_kegiatan: 10 }], error: null });
						return;
					}

					resolve({ error: null });
				},
			};
		},
	};
	const { module: rapor, restore } = loadWithMocks("../models/rapor.model", {
		"../constants/config": supabase,
	});

	try {
		const result = await rapor.deleteRapor({ id: 42 });

		assert.equal(result.status, "err");
		assert.equal(result.msg, deleteError);
	} finally {
		restore();
	}
});

test("deleteRapor deletes attendance rows for the rapor period before deleting the rapor", async () => {
	const calls = [];
	const supabase = {
		from(table) {
			const query = {
				table,
				select(columns) {
					calls.push({ table, action: "select", columns });
					return this;
				},
				delete() {
					calls.push({ table, action: "delete" });
					return this;
				},
				eq(column, value) {
					calls.push({ table, action: "eq", column, value });
					return this;
				},
				gte(column, value) {
					calls.push({ table, action: "gte", column, value });
					return this;
				},
				lte(column, value) {
					calls.push({ table, action: "lte", column, value });
					return this;
				},
				in(column, value) {
					calls.push({ table, action: "in", column, value });
					return this;
				},
				match(value) {
					calls.push({ table, action: "match", value });
					return { error: null };
				},
				single() {
					return { data: { nim: "123", rapor_ke: 1 }, error: null };
				},
				then(resolve) {
					if (table === "motion24_kegiatan") {
						resolve({
							data: [{ id_kegiatan: 10 }, { id_kegiatan: 11 }],
							error: null,
						});
						return;
					}

					resolve({ error: null });
				},
			};
			return query;
		},
	};
	const { module: rapor, restore } = loadWithMocks("../models/rapor.model", {
		"../constants/config": supabase,
	});

	try {
		const result = await rapor.deleteRapor({ id: 42 });

		assert.equal(result.status, "ok");
		assert.deepEqual(
			calls.filter((call) => call.table === "motion24_absensi"),
			[
				{ table: "motion24_absensi", action: "delete" },
				{ table: "motion24_absensi", action: "eq", column: "nim", value: "123" },
				{
					table: "motion24_absensi",
					action: "in",
					column: "id_kegiatan",
					value: [10, 11],
				},
			]
		);
		assert.ok(
			calls.some(
				(call) =>
					call.table === "motion24_kegiatan" &&
					call.action === "gte" &&
					call.column === "tanggal" &&
					call.value === "2026-01-01"
			)
		);
		assert.ok(
			calls.some(
				(call) =>
					call.table === "motion24_kegiatan" &&
					call.action === "lte" &&
					call.column === "tanggal" &&
					call.value === "2026-05-30"
			)
		);
		assert.deepEqual(calls.at(-1), {
			table: "motion24_rapor",
			action: "match",
			value: { id_rapor: 42 },
		});
	} finally {
		restore();
	}
});

test("login forwards trimmed otp and env api key to upstream auth", async () => {
	let sent;
	const fetch = async (url, options) => {
		sent = { url, options };
		return { json: async () => ({ message: "Kode OTP salah atau kedaluwarsa" }) };
	};
	const supabase = {
		from() {
			throw new Error("Supabase should not be queried after failed auth");
		},
	};
	const env = { url: process.env.EXTERNAL_AUTH_URL, key: process.env.EXTERNAL_AUTH_API_KEY };
	process.env.EXTERNAL_AUTH_URL = "http://gateway.test/auth/gateway";
	process.env.EXTERNAL_AUTH_API_KEY = "test-gateway-key";
	const { module: user, restore } = loadWithMocks("../models/user.model", {
		"../constants/config": supabase,
		"node-fetch": fetch,
	});

	try {
		const result = await user.login({ nim: "123", password: "secret", otp: " 123456 " });

		assert.equal(sent.url, "http://gateway.test/auth/gateway");
		assert.equal(sent.options.headers["X-API-KEY"], "test-gateway-key");
		assert.deepEqual(JSON.parse(sent.options.body), {
			nim: "123",
			password: "secret",
			otp: "123456",
		});
		assert.equal(result.status, "err");
		assert.equal(result.msg, "Kode OTP salah atau kedaluwarsa");
	} finally {
		restore();
		for (const [name, value] of [["EXTERNAL_AUTH_URL", env.url], ["EXTERNAL_AUTH_API_KEY", env.key]]) {
			if (value === undefined) delete process.env[name];
			else process.env[name] = value;
		}
	}
});

test("login omits the api key header when EXTERNAL_AUTH_API_KEY is unset", async () => {
	let sentHeaders;
	const fetch = async (url, options) => {
		sentHeaders = options.headers;
		return { json: async () => ({ success: false, message: "API key is missing" }) };
	};
	const supabase = {
		from() {
			throw new Error("Supabase should not be queried after failed auth");
		},
	};
	const key = process.env.EXTERNAL_AUTH_API_KEY;
	delete process.env.EXTERNAL_AUTH_API_KEY;
	const { module: user, restore } = loadWithMocks("../models/user.model", {
		"../constants/config": supabase,
		"node-fetch": fetch,
	});

	try {
		const result = await user.login({ nim: "123", password: "secret" });

		assert.equal("X-API-KEY" in sentHeaders, false);
		assert.equal(result.msg, "API key is missing");
	} finally {
		restore();
		if (key !== undefined) process.env.EXTERNAL_AUTH_API_KEY = key;
	}
});

const createAddUserSupabase = (calls, { failTable } = {}) => ({
	from(table) {
		return {
			insert(rows) {
				calls.push({ table, action: "insert", rows });
				return Promise.resolve({
					error: table === failTable ? { message: "insert failed" } : null,
				});
			},
			update(payload) {
				calls.push({ table, action: "update", payload });
				return this;
			},
			delete() {
				calls.push({ table, action: "delete" });
				return this;
			},
			eq(column, value) {
				calls.push({ table, action: "eq", column, value });
				return Promise.resolve({ error: null });
			},
		};
	},
});

test("addUser accepts the admin form's JSON proker list, including an empty one", async () => {
	const calls = [];
	const { module: user, restore } = loadWithMocks("../models/user.model", {
		"../constants/config": createAddUserSupabase(calls),
		"node-fetch": async () => ({ json: async () => ({}) }),
	});

	try {
		const empty = await user.addUser({
			nim: "245150307111000",
			nama: "Junior",
			id_jabatan: "10",
			id_kementerian: "9",
			id_proker: "[]",
		});
		assert.equal(empty.status, "ok");
		assert.equal(
			calls.some((call) => call.table === "motion24_pjProker"),
			false,
		);

		const withProker = await user.addUser({
			nim: "245150307111001",
			nama: "Staff",
			id_jabatan: "1",
			id_kementerian: "9",
			id_proker: "[5,7]",
		});
		assert.equal(withProker.status, "ok");
		assert.deepEqual(
			calls.find((call) => call.table === "motion24_pjProker").rows,
			[
				{ nim: "245150307111001", id_proker: 5 },
				{ nim: "245150307111001", id_proker: 7 },
			],
		);
	} finally {
		restore();
	}
});

test("addUser rejects an invalid proker list before writing anything", async () => {
	const calls = [];
	const { module: user, restore } = loadWithMocks("../models/user.model", {
		"../constants/config": createAddUserSupabase(calls),
		"node-fetch": async () => ({ json: async () => ({}) }),
	});

	try {
		const result = await user.addUser({
			nim: "245150307111002",
			nama: "Typo",
			id_proker: "5,abc",
		});
		assert.equal(result.status, "err");
		assert.equal(result.code, 400);
		assert.deepEqual(calls, []);
	} finally {
		restore();
	}
});

test("addUser removes the new member when saving their proker fails", async () => {
	const calls = [];
	const { module: user, restore } = loadWithMocks("../models/user.model", {
		"../constants/config": createAddUserSupabase(calls, {
			failTable: "motion24_pjProker",
		}),
		"node-fetch": async () => ({ json: async () => ({}) }),
	});

	try {
		const result = await user.addUser({
			nim: "245150307111003",
			nama: "Staff",
			id_proker: "[5]",
		});
		assert.equal(result.status, "err");
		assert.ok(
			calls.some(
				(call) => call.table === "motion24_anggotaBEM" && call.action === "delete",
			),
		);
		assert.ok(
			calls.some(
				(call) =>
					call.table === "motion24_anggotaBEM" &&
					call.action === "eq" &&
					call.value === "245150307111003",
			),
		);
	} finally {
		restore();
	}
});

test("updateUser clears existing proker when an empty list is sent", async () => {
	const calls = [];
	const { module: user, restore } = loadWithMocks("../models/user.model", {
		"../constants/config": createAddUserSupabase(calls),
		"node-fetch": async () => ({ json: async () => ({}) }),
	});

	try {
		const result = await user.updateUser(
			{ nama: "Jadi JS", id_jabatan: "10", id_proker: "" },
			{ nim: "245150307111004" },
		);
		assert.equal(result.status, "ok");
		assert.ok(
			calls.some(
				(call) => call.table === "motion24_pjProker" && call.action === "delete",
			),
		);
		assert.equal(
			calls.some(
				(call) => call.table === "motion24_pjProker" && call.action === "insert",
			),
			false,
		);
	} finally {
		restore();
	}
});

test("addRapor removes the new rapor and keeps attendance retry-safe when a later write fails", async () => {
	const writes = [];
	const supabase = {
		from(table) {
			return {
				insert(payload) {
					writes.push({ table, action: "insert", payload });
					return this;
				},
				select() {
					return this;
				},
				upsert(payload, options) {
					writes.push({ table, action: "upsert", payload, options });
					return this;
				},
				delete() {
					writes.push({ table, action: "delete" });
					return this;
				},
				eq(column, value) {
					writes.push({ table, action: "eq", column, value });
					return this;
				},
				then(resolve) {
					if (table === "motion24_rapor") {
						resolve({ data: [{ id_rapor: 99 }], error: null });
						return;
					}
					resolve({
						error: table === "motion24_nilai" ? { code: "23502" } : null,
					});
				},
			};
		},
	};
	const { module: rapor, restore } = loadWithMocks("../models/rapor.model", {
		"../constants/config": supabase,
	});

	try {
		const result = await rapor.addRapor({
			rapor_ke: 3,
			nim: "123",
			kehadiran: [{ id_kegiatan: 5, status: "hadir" }],
			nilai: [{ id_subaspek: 7, nilai: null }],
		});

		assert.equal(result.status, "err");
		assert.deepEqual(
			writes.find((w) => w.table === "motion24_absensi").options,
			{ onConflict: "id_kegiatan,nim" },
		);
		assert.ok(writes.some((w) => w.table === "motion24_rapor" && w.action === "delete"));
		assert.ok(
			writes.some(
				(w) => w.table === "motion24_rapor" && w.column === "id_rapor" && w.value === 99,
			),
		);
	} finally {
		restore();
	}
});

test("error responses map Postgres constraint codes to client errors", () => {
	const { error } = require("../constants/result");
	const statusOf = (message, code) => {
		let sent;
		error({ status: (s) => ({ json: () => (sent = s) }) }, message, code);
		return sent;
	};

	assert.equal(statusOf({ code: "23505", details: "Key exists" }), 409);
	assert.equal(statusOf({ code: "23502" }), 400);
	assert.equal(statusOf({ code: "23503" }), 400);
	assert.equal(statusOf({ code: "23514" }), 400);
	assert.equal(statusOf({ code: "22P02" }), 400);
	assert.equal(statusOf("boom"), 500);
	assert.equal(statusOf("not found", 404), 404);
});

test("login returns a readable message when the auth gateway is unreachable", async () => {
	const { module: user, restore } = loadWithMocks("../models/user.model", {
		"../constants/config": {},
		"node-fetch": async () => {
			throw new Error("connect ECONNREFUSED");
		},
	});

	try {
		const result = await user.login({ nim: "1", password: "secret", otp: "" });
		assert.equal(result.status, "err");
		assert.equal(typeof result.msg, "string");
	} finally {
		restore();
	}
});

test("deleteUser removes the photo at its stored path even after a rename", async () => {
	const calls = [];
	const supabase = {
		from(table) {
			return {
				select() {
					return this;
				},
				delete() {
					calls.push({ table, action: "delete" });
					return this;
				},
				eq() {
					return table === "motion24_anggotaBEM" && calls.length
						? Promise.resolve({ error: null })
						: this;
				},
				single() {
					return {
						data: {
							nama: "Nama Baru",
							kementerian: { singkatan: "ITS" },
							foto: "https://x.supabase.co/storage/v1/object/public/motion24_bucket/HC/Nama%20Lama",
						},
					};
				},
			};
		},
		storage: {
			from() {
				return {
					async remove(paths) {
						calls.push({ action: "remove", paths });
						return { data: [], error: null };
					},
				};
			},
		},
	};
	const { module: user, restore } = loadWithMocks("../models/user.model", {
		"../constants/config": supabase,
		"node-fetch": async () => ({ json: async () => ({}) }),
	});

	try {
		const result = await user.deleteUser({ nim: "123" });
		assert.deepEqual(calls.find((c) => c.action === "remove").paths, ["HC/Nama Lama"]);
		assert.equal(result.status, "ok");
		assert.ok(calls.some((c) => c.table === "motion24_anggotaBEM" && c.action === "delete"));
	} finally {
		restore();
	}
});

// Recording Supabase fake: every chained call is logged as [method, ...args] on its query,
// and the query resolves to responder(query) when awaited.
const recordingSupabase = (responder = () => ({ data: [], error: null })) => {
	const queries = [];
	return {
		queries,
		from(table) {
			const query = { table, ops: [] };
			queries.push(query);
			const proxy = new Proxy({}, {
				get(_target, prop) {
					if (prop === "then") {
						const result = responder(query);
						return (ok, ko) => Promise.resolve(result).then(ok, ko);
					}
					return (...args) => {
						query.ops.push([prop, ...args]);
						return proxy;
					};
				},
			});
			return proxy;
		},
	};
};
const opsOf = (query, method) => query.ops.filter((op) => op[0] === method).map((op) => op.slice(1));

test("rapor periods map to the agreed date ranges for every turn", async () => {
	const expected = [
		[1, "2026-01-01", "2026-05-30"],
		[2, "2026-05-31", "2026-09-08"],
		[3, "2026-09-09", "2026-12-31"],
		[4, "2026-10-18", "2026-12-17"],
		[9, "2026-01-01", "2026-12-31"],
	];
	for (const [turn, start, end] of expected) {
		const supabase = recordingSupabase();
		const { module: kementerian, restore } = loadWithMocks("../models/kementerian.model", {
			"../constants/config": supabase,
		});
		try {
			await kementerian.getKegiatanByIdKementerianRapor({ id: 1, turn });
			const query = supabase.queries[0];
			assert.deepEqual(opsOf(query, "gte"), [["tanggal", start]]);
			assert.deepEqual(opsOf(query, "lte"), [["tanggal", end]]);
		} finally {
			restore();
		}
	}
});

const editPayload = {
	rapor_ke: 2,
	hobi: "h",
	kesimpulan_diri: "k",
	feedback_c_level: "f",
	keterangan_absen: "-",
	motivasi: "m",
	nim: "123",
};

test("editRapor upserts attendance and deletes only stale rows of that rapor's period", async () => {
	const supabase = recordingSupabase((q) =>
		q.table === "motion24_kegiatan"
			? { data: [{ id_kegiatan: 10 }, { id_kegiatan: 11 }, { id_kegiatan: 12 }], error: null }
			: { data: null, error: null }
	);
	const { module: rapor, restore } = loadWithMocks("../models/rapor.model", {
		"../constants/config": supabase,
	});
	try {
		const result = await rapor.editRapor(
			{ id: 42 },
			{ ...editPayload, kehadiran: [{ id_kegiatan: 10, status: "hadir" }, { id_kegiatan: 12, status: "izin" }] }
		);
		assert.equal(result.status, "ok");
		const absensi = supabase.queries.filter((q) => q.table === "motion24_absensi");
		assert.equal(absensi.length, 2);
		const [up, del] = absensi;
		assert.deepEqual(up.ops, [
			[
				"upsert",
				[
					{ id_kegiatan: 10, nim: "123", status: "hadir" },
					{ id_kegiatan: 12, nim: "123", status: "izin" },
				],
				{ onConflict: "id_kegiatan,nim" },
			],
		]);
		assert.deepEqual(del.ops, [
			["delete"],
			["eq", "nim", "123"],
			["in", "id_kegiatan", [11]],
		]);
		const kegiatan = supabase.queries.find((q) => q.table === "motion24_kegiatan");
		assert.deepEqual(opsOf(kegiatan, "gte"), [["tanggal", "2026-05-31"]]);
		assert.deepEqual(opsOf(kegiatan, "lte"), [["tanggal", "2026-09-08"]]);
	} finally {
		restore();
	}
});

test("editRapor deletes nothing when the attendance upsert fails", async () => {
	const supabase = recordingSupabase((q) =>
		q.ops.some((op) => op[0] === "upsert")
			? { data: null, error: { code: "23503", message: "fk" } }
			: { data: [], error: null }
	);
	const { module: rapor, restore } = loadWithMocks("../models/rapor.model", {
		"../constants/config": supabase,
	});
	try {
		const result = await rapor.editRapor(
			{ id: 42 },
			{ ...editPayload, kehadiran: [{ id_kegiatan: 10, status: "hadir" }] }
		);
		assert.equal(result.status, "err");
		assert.equal(
			supabase.queries.some((q) => q.ops.some((op) => op[0] === "delete")),
			false
		);
	} finally {
		restore();
	}
});

test("editRapor upserts nilai on (id_rapor, id_subaspek) and deletes only unposted subaspek", async () => {
	const supabase = recordingSupabase();
	const { module: rapor, restore } = loadWithMocks("../models/rapor.model", {
		"../constants/config": supabase,
	});
	try {
		const result = await rapor.editRapor(
			{ id: 42 },
			{ ...editPayload, nilai: [{ id_subaspek: 7, nilai: 90 }, { id_subaspek: 8, nilai: 80 }] }
		);
		assert.equal(result.status, "ok");
		const nilai = supabase.queries.filter((q) => q.table === "motion24_nilai");
		assert.deepEqual(nilai[0].ops, [
			[
				"upsert",
				[
					{ id_rapor: 42, id_subaspek: 7, nilai: 90 },
					{ id_rapor: 42, id_subaspek: 8, nilai: 80 },
				],
				{ onConflict: "id_rapor,id_subaspek" },
			],
		]);
		assert.deepEqual(nilai[1].ops, [
			["delete"],
			["eq", "id_rapor", 42],
			["not", "id_subaspek", "in", "(7,8)"],
		]);
	} finally {
		restore();
	}
});

test("editRapor deletes no nilai when the nilai upsert fails", async () => {
	const supabase = recordingSupabase((q) =>
		q.ops.some((op) => op[0] === "upsert")
			? { data: null, error: { code: "23503", message: "fk" } }
			: { data: null, error: null }
	);
	const { module: rapor, restore } = loadWithMocks("../models/rapor.model", {
		"../constants/config": supabase,
	});
	try {
		const result = await rapor.editRapor(
			{ id: 42 },
			{ ...editPayload, nilai: [{ id_subaspek: 7, nilai: 90 }] }
		);
		assert.equal(result.status, "err");
		assert.equal(
			supabase.queries.some((q) => q.table === "motion24_nilai" && q.ops.some((op) => op[0] === "delete")),
			false
		);
	} finally {
		restore();
	}
});

test("addRapor upserts nilai on (id_rapor, id_subaspek)", async () => {
	const supabase = recordingSupabase((q) =>
		q.table === "motion24_rapor" ? { data: [{ id_rapor: 5 }], error: null } : { data: null, error: null }
	);
	const { module: rapor, restore } = loadWithMocks("../models/rapor.model", {
		"../constants/config": supabase,
	});
	try {
		await rapor.addRapor({ ...editPayload, nilai: [{ id_subaspek: 7, nilai: 90 }] });
		const nilai = supabase.queries.find((q) => q.table === "motion24_nilai");
		assert.deepEqual(nilai.ops[0][2], { onConflict: "id_rapor,id_subaspek" });
	} finally {
		restore();
	}
});

const cacheScenario = () => {
	const supabase = recordingSupabase((q) => {
		const has = (m) => q.ops.some((op) => op[0] === m);
		if (q.table === "motion24_rapor" && has("insert")) return { data: [{ id_rapor: 42 }], error: null };
		if (q.table === "motion24_rapor") return { data: { id_rapor: 42, nim: "123", rapor_ke: 1 }, error: null };
		if (q.table === "motion24_anggotaBEM") return { data: { absensi: [] }, error: null };
		return { data: [], error: null };
	});
	const user = loadWithMocks("../models/user.model", { "../constants/config": supabase });
	const rapor = loadWithMocks("../models/rapor.model", { "../constants/config": supabase });
	const kegiatan = loadWithMocks("../models/kegiatan.model", { "../constants/config": supabase });
	const readsFromSupabase = async () => {
		const before = supabase.queries.length;
		await user.module.getRaporByTurnNim({ nim: "123", turn: 1 });
		await user.module.getAbsensiByTurnNim({ nim: "123", turn: 1 });
		return supabase.queries.length - before;
	};
	return {
		user: user.module,
		rapor: rapor.module,
		kegiatan: kegiatan.module,
		readsFromSupabase,
		restore: () => {
			kegiatan.restore();
			rapor.restore();
			user.restore();
		},
	};
};

const raporWrites = {
	addRapor: (m) => m.rapor.addRapor({ ...editPayload }),
	editRapor: (m) => m.rapor.editRapor({ id: 42 }, { ...editPayload }),
	deleteRapor: (m) => m.rapor.deleteRapor({ id: 42 }),
};
for (const [name, write] of Object.entries(raporWrites)) {
	test(`${name} clears the cached rapor and absensi of that member`, async () => {
		const m = cacheScenario();
		try {
			require("../helpers/cache").clearPrefix("");
			assert.equal(await m.readsFromSupabase(), 2);
			assert.equal(await m.readsFromSupabase(), 0, "second read must be served from cache");
			const result = await write(m);
			assert.equal(result.status, "ok");
			assert.equal(await m.readsFromSupabase(), 2, "read after write must hit Supabase again");
		} finally {
			m.restore();
		}
	});
}

const kegiatanWrites = {
	addKegiatan: (m) => m.kegiatan.addKegiatan({ kegiatan: "x" }),
	updateKegiatan: (m) => m.kegiatan.updateKegiatan(5, { kegiatan: "y" }),
	deleteKegiatan: (m) => m.kegiatan.deleteKegiatan(5),
};
for (const [name, write] of Object.entries(kegiatanWrites)) {
	test(`${name} clears every cached absensi`, async () => {
		const m = cacheScenario();
		try {
			require("../helpers/cache").clearPrefix("");
			await m.readsFromSupabase();
			assert.equal(await m.readsFromSupabase(), 0);
			assert.equal((await write(m)).status, "ok");
			assert.equal(await m.readsFromSupabase(), 1, "only the absensi read must go back to Supabase");
		} finally {
			m.restore();
		}
	});
}

const loginWithGatewayData = async (gatewayBody, input) => {
	const lookups = [];
	const supabase = recordingSupabase(() => ({
		data: { nim: "123", nama: "N", kementerian: { id_kementerian: 5 }, motion24_admin: null },
		error: null,
	}));
	const { module: user, restore } = loadWithMocks("../models/user.model", {
		"../constants/config": supabase,
		"../constants/jwt": { generateToken: () => "backend-token" },
		"node-fetch": async () => ({ json: async () => gatewayBody }),
	});
	try {
		const result = await user.login(input);
		for (const q of supabase.queries) lookups.push(opsOf(q, "eq"));
		return { result, lookups };
	} finally {
		restore();
	}
};

test("login rejects a gateway nim that differs from the submitted nim, without a member lookup", async () => {
	const { result, lookups } = await loginWithGatewayData(
		{ success: true, data: { nim: "999" } },
		{ nim: "123", password: "p" }
	);
	assert.equal(result.status, "err");
	assert.equal(result.code, 401);
	assert.deepEqual(lookups, []);
});

test("login rejects a gateway success that carries no nim", async () => {
	const { result } = await loginWithGatewayData({ success: true, data: {} }, { nim: "123", password: "p" });
	assert.equal(result.status, "err");
	assert.equal(result.code, 401);
});

test("login looks the member up by the gateway nim and accepts a padded submitted nim", async () => {
	const { result, lookups } = await loginWithGatewayData(
		{ success: true, data: { nim: "123" }, token: "gateway-token" },
		{ nim: " 123 ", password: "p" }
	);
	assert.equal(result.status, "ok");
	assert.deepEqual(lookups, [[["nim", "123"]]]);
	assert.equal("externalToken" in result.data, false);
});

test("editRapor treats string kegiatan ids from the body as the same ids Supabase returns", async () => {
	const supabase = recordingSupabase((q) =>
		q.table === "motion24_kegiatan"
			? { data: [{ id_kegiatan: 5 }, { id_kegiatan: 6 }], error: null }
			: { data: null, error: null }
	);
	const { module: rapor, restore } = loadWithMocks("../models/rapor.model", {
		"../constants/config": supabase,
	});
	try {
		const result = await rapor.editRapor(
			{ id: 42 },
			{ ...editPayload, kehadiran: [{ id_kegiatan: "5", status: "hadir" }] }
		);
		assert.equal(result.status, "ok");
		const absensi = supabase.queries.filter((q) => q.table === "motion24_absensi");
		assert.equal(absensi[0].ops[0][1][0].id_kegiatan, 5);
		assert.deepEqual(opsOf(absensi[1], "in"), [["id_kegiatan", [6]]]);
	} finally {
		restore();
	}
});

test("editRapor rejects non-integer ids with 400 before any write", async () => {
	const bad = [
		{ kehadiran: [{ id_kegiatan: "5);x", status: "hadir" }] },
		{ kehadiran: [{ id_kegiatan: 1.5, status: "hadir" }] },
		{ nilai: [{ id_subaspek: "7,8", nilai: 1 }] },
		{ nilai: [{ id_subaspek: null, nilai: 1 }] },
	];
	for (const extra of bad) {
		const supabase = recordingSupabase();
		const { module: rapor, restore } = loadWithMocks("../models/rapor.model", {
			"../constants/config": supabase,
		});
		try {
			const result = await rapor.editRapor({ id: 42 }, { ...editPayload, ...extra });
			assert.equal(result.status, "err");
			assert.equal(result.code, 400);
			assert.equal(supabase.queries.length, 0);
		} finally {
			restore();
		}
	}
});

const supabase = require("../constants/config");
const fetch = require("node-fetch");
const { generateToken } = require("../constants/jwt");
const {
	calculateCommitmentScore,
	normalizeAttendanceStatus,
} = require("../constants/attendance");
const cache = require("../helpers/cache");
const pick = require("../helpers/pick");

const CREATE_FIELDS = ["nim", "nama", "id_jabatan", "id_kementerian"];
const UPDATE_FIELDS = ["nama", "id_jabatan", "id_kementerian"];
const { getRaporDateRange } = require("../constants/periods");

// Storage path of a member photo, read from its public URL so a later rename cannot change it.
const getPhotoPath = (foto) => {
	const marker = "/motion24_bucket/";
	const index = String(foto || "").indexOf(marker);
	if (index === -1) return null;
	return decodeURIComponent(foto.slice(index + marker.length).split("?")[0]);
};

const INVALID_PROKER = { status: "err", msg: "id_proker tidak valid", code: 400 };

// The admin sends proker ids as an array, a JSON array string ("[5,7]") or "5,7".
const parseProkerIds = (value) => {
	if (value === undefined || value === null || value === "") return [];

	let list = value;
	if (typeof value === "string") {
		const trimmed = value.trim();
		if (trimmed.startsWith("[")) {
			try {
				list = JSON.parse(trimmed);
			} catch (_error) {
				return null;
			}
		} else {
			list = trimmed.split(",");
		}
	}
	if (!Array.isArray(list)) return null;

	const ids = list
		.filter((id) => String(id).trim() !== "")
		.map((id) => Number(id));
	if (ids.some((id) => !Number.isInteger(id) || id <= 0)) return null;
	return [...new Set(ids)];
};

const user = {
	getAllUser: async () => {
		const cacheKey = "getAllUser";
		const cachedData = cache.get(cacheKey);
		if (cachedData) return { status: "ok", data: cachedData };

		const { data, error } = await supabase
			.from("motion24_anggotaBEM")
			.select(
				"nim, nama, foto, proker:motion24_proker(id_proker, proker), jabatan:motion24_jabatan(id_jabatan, jabatan), kementerian:motion24_kementerian(kementerian,singkatan, id_kementerian)"
			)
			.order("id_jabatan", { ascending: true })
			.order("id_kementerian", { ascending: true })
			.order("nim", { ascending: true });
		if (error) {
			return { status: "err", msg: error };
		}
		cache.set(cacheKey, data, 300); // 5 minutes cache
		return { status: "ok", data };
	},
	getUserByNIM: async (nim) => {
		const { data, error } = await supabase
			.from("motion24_anggotaBEM")
			.select(
				"nim, nama, foto, proker:motion24_proker(id_proker, proker), jabatan:motion24_jabatan(id_jabatan, jabatan), kementerian:motion24_kementerian(kementerian,singkatan, id_kementerian)"
			)
			.eq("nim", nim)
			.single();
		if (error) {
			return { status: "err", msg: error };
		}
		return { status: "ok", data };
	},
	getIdJabatan: async (nim) => {
		const { data, error } = await supabase
			.from("motion24_anggotaBEM")
			.select("id_jabatan")
			.eq("nim", nim)
			.single();
		if (error) {
			return { status: "err", msg: error };
		}
		return { status: "ok", data: data.id_jabatan };
	},
	getUserByKementerianJabatan: async ({ id_kementerian, id_jabatan }) => {
		const { data, error } = await supabase
			.from("motion24_anggotaBEM")
			.select(
				"nim, nama, foto, proker:motion24_proker(id_proker, proker), jabatan:motion24_jabatan(id_jabatan, jabatan), kementerian:motion24_kementerian(kementerian,singkatan, id_kementerian)"
			)
			.eq("id_kementerian", id_kementerian)
			.eq("id_jabatan", id_jabatan)
			.order("id_kementerian", { ascending: true })
			.order("id_jabatan", { ascending: true });
		if (error) {
			return { status: "err", msg: error };
		}
		return { status: "ok", data };
	},

	getRaporByNim: async (nim) => {
		const { data, error } = await supabase
			.from("motion24_rapor")
			.select(
				"id_rapor, nim, rapor_ke, hobi, motivasi, feedback_c_level, keterangan_absen, user:motion24_anggotaBEM(nama, foto, proker:motion24_proker(id_proker, proker), jabatan:motion24_jabatan(id_jabatan, jabatan), kementerian:motion24_kementerian(kementerian,singkatan, id_kementerian)) , detail:motion24_nilai(id_subaspek, nilai, sub_aspek:motion24_detailAspek(sub_aspek, id_aspek, aspek:motion24_aspek(aspek)))"
			)
			.eq("nim", nim)
			.order("id_rapor", { ascending: true });
		if (error) {
			return { status: "err", msg: error };
		}
		return { status: "ok", data };
	},
	getRaporByTurnNim: async ({ nim, turn }) => {
		const cacheKey = `rapor_${nim}_${turn}`;
		const cachedData = cache.get(cacheKey);
		if (cachedData) return { status: "ok", data: cachedData };

		const { data, error } = await supabase
			.from("motion24_rapor")
			.select(
				"id_rapor, nim, rapor_ke, hobi, motivasi, feedback_c_level, keterangan_absen, user:motion24_anggotaBEM(nama, foto, proker:motion24_proker(id_proker, proker), jabatan:motion24_jabatan(id_jabatan, jabatan), kementerian:motion24_kementerian(kementerian,singkatan, id_kementerian)) , detail:motion24_nilai(id_subaspek, nilai, sub_aspek:motion24_detailAspek(sub_aspek, deskripsi, id_aspek, aspek:motion24_aspek(aspek)))"
			)
			.eq("nim", nim)
			.eq("rapor_ke", turn)
			.order("id_rapor", { ascending: true })
			.single();
		if (error) {
			return { status: "err", msg: error };
		}
	
		cache.set(cacheKey, data, 300); // 5 minutes cache
		return { status: "ok", data };
	},
	getAbsensiByTurnNim: async ({ nim, turn }) => {
		const cacheKey = `absensi_${nim}_${turn}`;
		const cachedData = cache.get(cacheKey);
		if (cachedData) return { status: "ok", data: cachedData };

		const tanggal = getRaporDateRange(turn);
		const { data, error } = await supabase
			.from("motion24_anggotaBEM")
			.select(
				"absensi:motion24_absensi(id_kegiatan,status, kegiatan:motion24_kegiatan(kegiatan, tanggal, created_at))"
			)
			.eq("nim", nim)
			.gte("absensi.kegiatan.tanggal", tanggal.start)
			.lte("absensi.kegiatan.tanggal", tanggal.end)
			.order("id_kegiatan", {
				foreignTable: "motion24_absensi",
				ascending: true,
			})
			.single();
		if (error) {
			return { status: "err", msg: error };
		}
		const dataAbsensi = data.absensi.filter((item) => item.kegiatan !== null);
		const normalizedAbsensi = dataAbsensi.map((item) => ({
			...item,
			status: normalizeAttendanceStatus(item.status),
		}));
		const totalKehadiran = normalizedAbsensi.filter(
			(item) => item.status === "hadir" || item.status === "surat_sakit"
		).length;
		const totalKegiatan = dataAbsensi.length;
		const commitmentScore = calculateCommitmentScore(normalizedAbsensi);
		
		const responseData = {
			nim,
			totalKegiatan,
			totalKehadiran,
			persentaseKehadiran: commitmentScore,
			commitmentScore,
			dataAbsensi: normalizedAbsensi,
		};
		
		cache.set(cacheKey, responseData, 300); // 5 minutes cache
		
		return {
			status: "ok",
			data: responseData,
		};
	},
	login: async ({ nim: submittedNim, password, otp }) => {
		const nim = String(submittedNim ?? "").trim();
		try {
			const authUrl =
				process.env.EXTERNAL_AUTH_URL;
			let login;
			try {
				login = await fetch(authUrl, {
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						...(process.env.EXTERNAL_AUTH_API_KEY && {
							"X-API-KEY": process.env.EXTERNAL_AUTH_API_KEY,
						}),
					},
					body: JSON.stringify({
						nim,
						password,
						otp: String(otp ?? "").trim(),
					}),
				}).then((res) => res.json());
			} catch (err) {
				console.error("login gateway failed:", err);
				return {
					status: "err",
					msg: "Login gagal diproses. Coba lagi nanti.",
					code: 502,
				};
			}
			const isAuthenticated =
				login.success === true || login.message === "successfully logged in";
			if (!isAuthenticated) {
				return {
					status: "err",
					msg: login.message || login.error || login.msg || "login failed",
					code: 401,
				};
			}
			// Only trust the identity the gateway authenticated, and it must be the one submitted.
			const gatewayNim = String(login.data?.nim ?? "").trim();
			if (!gatewayNim || gatewayNim !== nim) {
				return { status: "err", msg: "login failed", code: 401 };
			}
			const { data, error } = await supabase
				.from("motion24_anggotaBEM")
				.select(
					"nim,nama, proker:motion24_proker(id_proker, proker), jabatan:motion24_jabatan(jabatan, id_jabatan), kementerian:motion24_kementerian(kementerian,singkatan, id_kementerian), motion24_admin(nim)"
				)
				.eq("nim", gatewayNim)
				.single();

			if (error?.code === "PGRST116") {
				return { status: "err", msg: "not bem member", code: 403 };
			}

			if (error) {
				throw error;
			}

			if (data) {
				const isAdmin =
					Boolean(data.motion24_admin) || data.kementerian?.id_kementerian === 10;
				const token = generateToken({ nim: data.nim, isAdmin });

				return {
					status: "ok",
					data: {
						prodi: login.data?.prodi,
						token,
						isAdmin,
						...data,
					},
				};
			}
			return { status: "err", msg: "not bem member", code: 403 };
		} catch (err) {
			console.error("login failed:", err);
			return {
				status: "err",
				msg: "Login gagal diproses. Coba lagi nanti.",
			};
		}
	},
	addUser: async (body, file) => {
		const data = pick(body, CREATE_FIELDS);
		const { id_kementerian, nama } = data;
		const prokerIds = parseProkerIds(body.id_proker);
		if (!prokerIds) return INVALID_PROKER;
		data.foto = "";
		if (file && file.size > 0) {
			// Get kementerian
			const {
				data: { singkatan },
			} = await supabase
				.from("motion24_kementerian")
				.select("singkatan")
				.eq("id_kementerian", id_kementerian)
				.single();
			const pathname = `${singkatan}/${nama}`;

			//handle upload file
			const [
				{ error: errUpload },
				{
					data: { publicUrl },
				},
			] = await Promise.all([
				supabase.storage.from("motion24_bucket").upload(pathname, file.buffer, {
					cacheControl: "3600",
					contentType: file.mimetype,
				}),
				supabase.storage.from("motion24_bucket").getPublicUrl(pathname),
			]);

			if (errUpload) {
				return { status: "err", msg: errUpload };
			}

			data.foto = publicUrl;
		}

		const { error } = await supabase.from("motion24_anggotaBEM").insert(data);
		if (error) {
			return { status: "err", msg: error };
		}
		if (prokerIds.length > 0) {
			const { error } = await supabase.from("motion24_pjProker").insert(
				prokerIds.map((id) => ({
					nim: data.nim,
					id_proker: id,
				}))
			);
			if (error) {
				// Undo the member insert so a failed request leaves no half-saved user.
				await supabase.from("motion24_anggotaBEM").delete().eq("nim", data.nim);
				return { status: "err", msg: error };
			}
		}
		
		cache.clearPrefix("getAllUser");
		cache.clearPrefix("rapor_");
		cache.clearPrefix("absensi_");
		
		return { status: "ok", msg: "success add user" };
	},
	updateUser: async (body, { nim }, file) => {
		const data = pick(body, UPDATE_FIELDS);
		const hasProker = body.id_proker !== undefined;
		const prokerIds = parseProkerIds(body.id_proker);
		if (!prokerIds) return INVALID_PROKER;
		if (file && file.size > 0) {
			const { data: currentUser, error: errCurrentUser } = await supabase
				.from("motion24_anggotaBEM")
				.select("nama, foto, kementerian:motion24_kementerian(singkatan)")
				.eq("nim", nim)
				.single();
			if (errCurrentUser || !currentUser) {
				return errCurrentUser
					? { status: "err", msg: errCurrentUser }
					: { status: "err", msg: "user not found", code: 404 };
			}

			let singkatan = currentUser.kementerian.singkatan;
			if (data.id_kementerian) {
				const { data: kementerian, error: errKementerian } = await supabase
					.from("motion24_kementerian")
					.select("singkatan")
					.eq("id_kementerian", data.id_kementerian)
					.single();
				if (errKementerian || !kementerian) {
					return { status: "err", msg: errKementerian || "kementerian not found" };
				}
				singkatan = kementerian.singkatan;
			}

			const oldPathname = `${currentUser.kementerian.singkatan}/${currentUser.nama}`;
			const newPathname = `${singkatan}/${data.nama || currentUser.nama}`;
			const { error: errUpload } = await supabase.storage
				.from("motion24_bucket")
				.upload(newPathname, file.buffer, {
					cacheControl: "3600",
					contentType: file.mimetype,
					upsert: true,
				});
			if (errUpload) {
				return { status: "err", msg: errUpload };
			}

			const oldPhotoPath = getPhotoPath(currentUser.foto) || oldPathname;
			if (currentUser.foto && oldPhotoPath !== newPathname) {
				const { error: errRemove } = await supabase.storage
					.from("motion24_bucket")
					.remove([oldPhotoPath]);
				if (errRemove) {
					return { status: "err", msg: errRemove };
				}
			}

			const {
				data: { publicUrl },
			} = supabase.storage.from("motion24_bucket").getPublicUrl(newPathname);
			data.foto = publicUrl;
		}
		const { error } = await supabase
			.from("motion24_anggotaBEM")
			.update(data)
			.eq("nim", nim);
		if (error) {
			return { status: "err", msg: error };
		}
		// A sent proker list replaces the member's proker; an empty one clears it.
		if (hasProker) {
			const { error: errDelete } = await supabase
				.from("motion24_pjProker")
				.delete()
				.eq("nim", nim);
			if (errDelete) {
				return { status: "err", msg: errDelete };
			}

			if (prokerIds.length > 0) {
				const { error: errInsert } = await supabase
					.from("motion24_pjProker")
					.insert(prokerIds.map((id) => ({ nim, id_proker: id })));
				if (errInsert) {
					return { status: "err", msg: errInsert };
				}
			}
		}
		
		cache.clearPrefix("getAllUser");
		cache.clearPrefix(`rapor_${nim}`);
		cache.clearPrefix(`absensi_${nim}`);
		
		return { status: "ok", msg: "success update user" };
	},
		deleteUser: async ({ nim }) => {
			//delete storage
			const { data } = await supabase
				.from("motion24_anggotaBEM")
				.select("kementerian:motion24_kementerian(singkatan), nama, foto")
				.eq("nim", nim)
				.single();
			if (!data) {
				return { status: "err", msg: "user not found", code: 404 };
			}
			const photoPath = getPhotoPath(data.foto);
			if (photoPath) {
				// A photo already missing from storage must not block deleting the member.
				const { error } = await supabase.storage
					.from("motion24_bucket")
					.remove([photoPath]);
				if (error) {
					return { status: "err", msg: "Gagal menghapus foto!" };
				}
			}
		const { error } = await supabase
			.from("motion24_anggotaBEM")
			.delete()
			.eq("nim", nim);
		if (error) {
			return { status: "err", msg: error };
		}
		
		cache.clearPrefix("getAllUser");
		cache.clearPrefix(`rapor_${nim}`);
		cache.clearPrefix(`absensi_${nim}`);
		
		return { status: "ok", msg: "success delete user" };
	},
		isAdmin: async ({ nim }) => {
			const { data, error } = await supabase
				.from("motion24_anggotaBEM")
				.select("id_kementerian, motion24_admin(nim)")
				.eq("nim", `${nim}`);

		if (error || !data || data.length === 0) {
			return { status: "err", data: { isAdmin: false } };
		}

		const user = data[0];

		if (user.motion24_admin || user.id_kementerian === 10) {
			return { status: "ok", data: { isAdmin: true } };
		}

		return { status: "err", data: { isAdmin: false } };
	},
};

module.exports = user;

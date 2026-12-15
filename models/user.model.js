const supabase = require("../constants/config");
const fetch = require("node-fetch");
const { generateToken } = require("../constants/jwt");
const {
	calculateCommitmentScore,
	normalizeAttendanceStatus,
} = require("../constants/attendance");
const cache = require("../helpers/cache");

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

		//get count of kegiatan where tanggal between start and end
		let tanggal = null;
		switch (Number(turn)) {
			case 1:
				tanggal = {
					start: "2026-01-01",
					end: "2026-05-30",
				};
				break;
			case 2:
				tanggal = {
					start: "2026-05-31",
					end: "2026-09-08",
				};
				break;
			case 3:
				tanggal = {
					start: "2026-09-09",
					end: "2026-12-31",
				};
				break;
			default:
				tanggal = {
					start: "2026-01-01",
					end: "2026-12-31",
				};
		}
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
	login: async ({ nim, password, otp }) => {
		try {
			const authUrl =
				process.env.EXTERNAL_AUTH_URL;
			const login = await fetch(authUrl, {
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
			})
				.then((res) => res.json())
				.catch((err) => {
					throw err;
				});
			const isAuthenticated =
				login.success === true || login.message === "successfully logged in";
			if (!isAuthenticated) {
				return {
					status: "err",
					msg: login.message || login.error || login.msg || "login failed",
				};
			}
			const { data, error } = await supabase
				.from("motion24_anggotaBEM")
				.select(
					"nim,nama, proker:motion24_proker(id_proker, proker), jabatan:motion24_jabatan(jabatan, id_jabatan), kementerian:motion24_kementerian(kementerian,singkatan, id_kementerian), motion24_admin(nim)"
				)
				.eq("nim", nim)
				.single();

			if (error?.code === "PGRST116") {
				return { status: "err", msg: "not bem member" };
			}

			if (error) {
				throw error;
			}

			if (data) {
				const isAdmin =
					Boolean(data.motion24_admin) || data.kementerian?.id_kementerian === 2;
				const externalToken = login.token || login.data?.token;
				const token = generateToken({ nim: data.nim, isAdmin });

				return {
					status: "ok",
					data: {
						prodi: login.data?.prodi,
						token,
						externalToken,
						isAdmin,
						...data,
					},
				};
			}
			return { status: "err", msg: "not bem member" };
		} catch (err) {
			console.error("login failed:", err);
			return {
				status: "err",
				msg: "Login gagal diproses. Coba lagi nanti.",
			};
		}
	},
	addUser: async (data, file) => {
		const { id_kementerian, nama } = data;
		const prokerIds = parseProkerIds(data.id_proker);
		if (!prokerIds) return INVALID_PROKER;
		delete data.id_proker;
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
	updateUser: async (data, { nim }, file) => {
		const hasProker = data.id_proker !== undefined;
		const prokerIds = parseProkerIds(data.id_proker);
		if (!prokerIds) return INVALID_PROKER;
		delete data.id_proker;
		if (file && file.size > 0) {
			const { data: currentUser, error: errCurrentUser } = await supabase
				.from("motion24_anggotaBEM")
				.select("nama, foto, kementerian:motion24_kementerian(singkatan)")
				.eq("nim", nim)
				.single();
			if (errCurrentUser || !currentUser) {
				return { status: "err", msg: errCurrentUser || "user not found" };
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
				return { status: "err", msg: "user not found" };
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

		if (user.motion24_admin || user.id_kementerian === 2) {
			return { status: "ok", data: { isAdmin: true } };
		}

		return { status: "err", data: { isAdmin: false } };
	},
};

module.exports = user;

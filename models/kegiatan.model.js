const supabase = require("../constants/config");
const cache = require("../helpers/cache");
const pick = require("../helpers/pick");

const FIELDS = ["kegiatan", "tanggal", "id_kementerian"];

const kegiatan = {
	getAllKegiatan: async () => {
		const { data, error } = await supabase
			.from("motion24_kegiatan")
			.select("id_kegiatan, id_kementerian, kegiatan, tanggal, kementerian:motion24_kementerian(kementerian, singkatan)")
			.order("id_kementerian", { ascending: true });
		if (error) {
			return { status: "err", msg: error };
		}
		return { status: "ok", data };
	},
	getKegiatanById: async (id) => {
		const { data, error } = await supabase
			.from("motion24_kegiatan")
			.select("id_kegiatan, id_kementerian, kegiatan, tanggal, kementerian:motion24_kementerian(kementerian, singkatan)")
			.eq("id_kegiatan", id);
		if (error) {
			return { status: "err", msg: error };
		}
		return { status: "ok", data };
	},
	addKegiatan: async (data) => {
		const { error } = await supabase.from("motion24_kegiatan").insert(pick(data, FIELDS));
		if (error) {
			return { status: "err", msg: error };
		}
		cache.clearPrefix("absensi_");
		return { status: "ok", msg: "success add kegiatan" };
	},
	updateKegiatan: async (id, data) => {
		const { error } = await supabase
			.from("motion24_kegiatan")
			.update(pick(data, FIELDS))
			.eq("id_kegiatan", id);
		if (error) {
			return { status: "err", msg: error };
		}
		cache.clearPrefix("absensi_");
		return { status: "ok", msg: "success update kegiatan" };
	},
	deleteKegiatan: async (id) => {
		const { error } = await supabase
			.from("motion24_kegiatan")
			.delete()
			.eq("id_kegiatan", id);
		if (error) {
			return { status: "err", msg: error };
		}
		cache.clearPrefix("absensi_");
		return { status: "ok", msg: "success delete kegiatan" };
	},
};

module.exports = kegiatan;

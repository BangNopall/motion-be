const supabase = require("../constants/config");
const { getRaporDateRange } = require("../constants/periods");

const kementerian = {
	getAllKementerian: async () => {
		const { data, error } = await supabase
			.from("motion24_kementerian")
			.select(
				"id_kementerian, kementerian, singkatan, proker:motion24_proker(id_proker, proker)"
			)
			.order("id_kementerian", { ascending: true });
		if (error) {
			return { status: "err", msg: error };
		}
		return { status: "ok", data };
	},
	getKementerianById: async (id) => {
		const { data, error } = await supabase
			.from("motion24_kementerian")
			.select(
				"id_kementerian, kementerian, singkatan, proker:motion24_proker(id_proker, proker)"
			)
			.eq("id_kementerian", id);
		if (error) {
			return { status: "err", msg: error };
		}
		return { status: "ok", data };
	},
	getKegiatanByIdKementerian: async (id) => {
		const { data, error } = await supabase
			.from("motion24_kegiatan")
			.select("id_kegiatan, kegiatan")
			.eq("id_kementerian", id);
		if (error) {
			return { status: "err", msg: error };
		}
		return { status: "ok", data };
	},
	getProkerByIdKementerian: async (id) => {
		const { data, error } = await supabase
			.from("motion24_proker")
			.select("id_proker, proker")
			.eq("id_kementerian", id);
		if (error) {
			return { status: "err", msg: error };
		}
		return { status: "ok", data };
	},
	getKegiatanByIdKementerianRapor: async ({ id, turn }) => {
		const tanggal = getRaporDateRange(turn);
		const { data, error } = await supabase
			.from("motion24_kegiatan")
			.select("id_kegiatan, kegiatan")
			.eq("id_kementerian", id)
			.gte("tanggal", tanggal.start)
			.lte("tanggal", tanggal.end)
			.order("id_kegiatan", { ascending: true });
		if (error) {
			return { status: "err", msg: error };
		}
		return { status: "ok", data };
	},
};

module.exports = kementerian;

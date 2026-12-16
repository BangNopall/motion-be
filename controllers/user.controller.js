const model = require("../models/user.model");
const { success, error } = require("../constants/result");
const {
	FAREWELL_RELEASE_AT,
	JUNIOR_STAFF_JABATAN_ID,
	RAPOR_TURN_3_RELEASE_AT,
	isReleased,
} = require("../constants/periods");

// Mirrors the member frontend's gates: junior staff farewell rapor, then turn 3 for everyone else.
const isReleasedFor = (idJabatan, turn) =>
	isReleased(
		idJabatan === JUNIOR_STAFF_JABATAN_ID
			? FAREWELL_RELEASE_AT
			: Number(turn) === 3
				? RAPOR_TURN_3_RELEASE_AT
				: null
	);

const isRaporReleased = async ({ nim, turn }) => {
	const jabatan = await model.getIdJabatan(nim);
	if (jabatan.status !== "ok") return jabatan;
	return { status: "ok", data: isReleasedFor(jabatan.data, turn) };
};

const user = {
	getAllUser: async (_req, res) => {
		model
			.getAllUser()
			.then((result) => {
				if (result.status == "ok") {
					success(res, result.data);
				} else {
					error(res, result.msg, result.code);
				}
			})
			.catch((err) => {
				console.log(err);
				error(res, err);
			});
	},
	getUserByNim: async (req, res) => {
		model
			.getUserByNIM(req.params.nim)
			.then((result) => {
				if (result.status == "ok") {
					success(res, result.data);
				} else {
					error(res, result.msg, result.code);
				}
			})
			.catch((err) => {
				error(res, err);
			});
	},
	getUserByKementerianJabatan: async (req, res) => {
		model
			.getUserByKementerianJabatan(req.params)
			.then((result) => {
				if (result.status == "ok") {
					success(res, result.data);
				} else {
					error(res, result.msg, result.code);
				}
			})
			.catch((err) => {
				error(res, err);
			});
	},

	getRaporByNim: async (req, res) => {
		Promise.all([
			model.getRaporByNim(req.params.nim),
			req.user?.isAdmin === true ? null : model.getIdJabatan(req.params.nim),
		])
			.then(([result, jabatan]) => {
				if (result.status != "ok") return error(res, result.msg, result.code);
				if (!jabatan) return success(res, result.data);
				if (jabatan.status !== "ok") return error(res, jabatan.msg, jabatan.code);
				success(
					res,
					result.data.filter((row) => isReleasedFor(jabatan.data, row.rapor_ke))
				);
			})
			.catch((err) => {
				error(res, err);
			});
	},

	getRaporByTurnNim: async (req, res) => {
		Promise.resolve(
			req.user?.isAdmin === true ? { status: "ok", data: true } : isRaporReleased(req.params)
		)
			.then((gate) => {
				if (gate.status !== "ok") return gate;
				if (!gate.data) return { status: "err", msg: "Rapor belum dirilis.", code: 403 };
				return model.getRaporByTurnNim(req.params);
			})
			.then((result) => {
				if (result.status == "ok") {
					success(res, result.data);
				} else {
					error(res, result.msg, result.code);
				}
			})
			.catch((err) => {
				error(res, err);
			});
	},
	getAbsensiByTurnNim: async (req, res) => {
		model
			.getAbsensiByTurnNim(req.params)
			.then((result) => {
				if (result.status == "ok") {
					success(res, result.data);
				} else {
					error(res, result.msg, result.code);
				}
			})
			.catch((err) => {
				error(res, err);
			});
	},

	login: async (req, res) => {
		model
			.login(req.body)
			.then((result) => {
				if (result.status == "ok") {
					success(res, result.data);
				} else {
					error(res, result.msg, result.code);
				}
			})
			.catch((err) => {
				error(res, err);
			});
	},
	addUser: async (req, res) => {
		model
			.addUser(req.body, req.file)
			.then((result) => {
				if (result.status == "ok") {
					success(res, result.msg);
				} else {
					error(res, result.msg, result.code);
				}
			})
			.catch((err) => {
				error(res, err);
			});
	},
	updateUser: async (req, res) => {
		model
			.updateUser(req.body, req.params, req.file)
			.then((result) => {
				if (result.status == "ok") {
					success(res, result.msg);
				} else {
					error(res, result.msg, result.code);
				}
			})
			.catch((err) => {
				error(res, err);
			});
	},
	deleteUser: async (req, res) => {
		model
			.deleteUser(req.params)
			.then((result) => {
				if (result.status == "ok") {
					success(res, result.msg);
				} else {
					error(res, result.msg, result.code);
				}
			})
			.catch((err) => {
				error(res, err);
			});
	},
	isAdmin: async (req, res) => {
		model
			.isAdmin(req.params)
			.then((result) => {
				if (result.status == "ok") {
					success(res, result.data);
				} else {
					return res.status(403).json({
						status: "error",
						data: result.data,
					});
				}
			})
			.catch((err) => {
				console.error(err);
				return res.status(403).json({
					status: "error",
					data: { isAdmin: false },
				});
			});
	},
};

module.exports = user;

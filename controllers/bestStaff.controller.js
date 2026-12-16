const model = require("../models/bestStaff.model");
const { success, error } = require("../constants/result");
const { BEST_STAFF_RELEASE_AT, isReleased } = require("../constants/periods");

const isAdmin = (req) => req.user?.isAdmin === true;

const bestStaff = {
	getAllBestStaff: async (req, res) => {
		model
			.getAllBestStaff()
			.then((result) => {
				if (result.status == "ok") {
					// The model cache is shared across users, so filter per request.
					success(
						res,
						isAdmin(req)
							? result.data
							: result.data.filter((row) => isReleased(BEST_STAFF_RELEASE_AT[row.phase]))
					);
				} else {
					error(res, result.msg, result.code);
				}
			})
			.catch((err) => {
				error(res, err);
			});
	},
	getBestStaffByPhase: async (req, res) => {
		if (!isAdmin(req) && !isReleased(BEST_STAFF_RELEASE_AT[req.params.phase])) {
			return error(res, "Best Staff fase ini belum dirilis.", 403);
		}
		model
			.getBestStaffByPhase(req.params)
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
	addBestStaff: async (req, res) => {
		model
			.addBestStaff(req.body)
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
	updateBestStaff: async (req, res) => {
		model
			.updateBestStaff(req.body, req.params)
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
	deleteBestStaff: async (req, res) => {
		model
			.deleteBestStaff(req.params)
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
};

module.exports = bestStaff;

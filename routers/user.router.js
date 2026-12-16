const express = require("express");
const router = express.Router();
const controller = require("../controllers/user.controller");
const {
	authenticate,
	requireAdmin,
	requireSelfOrAdmin,
} = require("../middleware/auth.middleware");
const { loginLimiter } = require("../middleware/loginLimiter.middleware");
const multer = require("multer");
const upload = multer({
    limits: {
        fileSize: 1024 * 1024 * 5,
    },
});

router.get("/", requireAdmin, controller.getAllUser);
router.get("/:nim", requireAdmin, controller.getUserByNim);
router.get(
	"/kementerian/:id_kementerian/jabatan/:id_jabatan",
	requireAdmin,
	controller.getUserByKementerianJabatan
);
router.get("/:nim/rapor", requireSelfOrAdmin("nim"), controller.getRaporByNim);
router.get("/:nim/rapor/:turn", requireSelfOrAdmin("nim"), controller.getRaporByTurnNim);
router.get("/:nim/absensi/:turn", requireSelfOrAdmin("nim"), controller.getAbsensiByTurnNim);
router.post("/", requireAdmin, upload.single("foto"), controller.addUser);
router.post("/login", loginLimiter, controller.login);
router.put("/:nim", requireAdmin, upload.single("foto"), controller.updateUser);
router.delete("/:nim", requireAdmin, controller.deleteUser);

module.exports = router;

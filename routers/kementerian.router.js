const express = require("express");
const router = express.Router();
const controller = require("../controllers/kementerian.controller");
const { authenticate } = require("../middleware/auth.middleware");

router.get("/", authenticate, controller.getAllKementerian);
router.get("/:id", authenticate, controller.getKementerianById);
router.get("/:id/kegiatan", authenticate, controller.getKegiatanByIdKementerian);
router.get("/:id/kegiatan/rapor/:turn", authenticate, controller.getKegiatanByIdKementerianRapor);
router.get("/:id/proker", authenticate, controller.getProkerByIdKementerian);

module.exports = router;

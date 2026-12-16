const express = require("express");
const router = express.Router();
const controller = require("../controllers/jabatan.controller");
const { authenticate, requireAdmin } = require("../middleware/auth.middleware");

router.get("/", authenticate, controller.getAllJabatan);
router.get("/:id", authenticate, controller.getJabatanById);
router.get("/:id/users", requireAdmin, controller.getUserByIdJabatan);
router.get("/:id/aspek", authenticate, controller.getAspekByIdJabatan);

module.exports = router;

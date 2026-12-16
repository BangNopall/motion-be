const express = require("express");
const router = express.Router();
const controller = require("../controllers/proker.controller");
const { authenticate, requireAdmin } = require("../middleware/auth.middleware");

router.get("/", authenticate, controller.getAllProker);
router.get("/:id", authenticate, controller.getProkerById);
router.get("/:id/pj_bem", requireAdmin, controller.getPJByIdProker);

module.exports = router;

const express = require("express");
const router = express.Router();
const controller = require("../controllers/bestStaff.controller");
const { authenticate, requireAdmin } = require("../middleware/auth.middleware");

router.get("/", authenticate, controller.getAllBestStaff);
router.get("/:phase", authenticate, controller.getBestStaffByPhase);
router.post("/", requireAdmin, controller.addBestStaff);
router.put("/:id", requireAdmin, controller.updateBestStaff);
router.delete("/:id", requireAdmin, controller.deleteBestStaff);
module.exports = router;

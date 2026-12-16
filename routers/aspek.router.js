const express = require("express");
const router = express.Router();
const controller = require("../controllers/aspek.controller");
const { authenticate, requireAdmin } = require("../middleware/auth.middleware");

router.get("/", authenticate, controller.getAllAspek);
router.get("/:id", authenticate, controller.getAspekById);
router.get("/:column/:value", authenticate, controller.getAspekByCol);
router.post("/", requireAdmin, controller.addAspek);
router.put("/:id", requireAdmin, controller.updateAspek);
router.delete("/:id", requireAdmin, controller.deleteAspek);

module.exports = router;

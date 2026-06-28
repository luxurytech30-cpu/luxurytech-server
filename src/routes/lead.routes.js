const router = require("express").Router();
const controller = require("../controllers/lead.controller");
router.get("/", controller.listLeads);
router.get("/:id", controller.getLead);
router.patch("/:id/status", controller.updateStatus);
module.exports = router;

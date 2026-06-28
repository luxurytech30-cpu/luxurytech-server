const router = require("express").Router();
const controller = require("../controllers/facebookWebhook.controller");
router.get("/facebook-leads", controller.verifyWebhook);
router.post("/facebook-leads", controller.receiveWebhook);
module.exports = router;

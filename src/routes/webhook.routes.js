const router = require("express").Router();
const controller = require("../controllers/facebookWebhook.controller");
const greenApiController = require("../controllers/greenApiWebhook.controller");
router.get("/facebook-leads", controller.verifyWebhook);
router.post("/facebook-leads", controller.receiveWebhook);
router.post("/green-api", greenApiController.receiveGreenApiWebhook);
module.exports = router;

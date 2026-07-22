const router = require("express").Router();
const controller = require("../controllers/facebookWebhook.controller");
const whatsappController = require("../controllers/whatsappWebhook.controller");
router.get("/facebook-leads", controller.verifyWebhook);
router.post("/facebook-leads", controller.receiveWebhook);
router.get("/whatsapp", whatsappController.verifyWebhook);
router.post("/whatsapp", whatsappController.receiveWebhook);
router.post("/whatsapp/test", whatsappController.receiveTestWebhook);
module.exports = router;

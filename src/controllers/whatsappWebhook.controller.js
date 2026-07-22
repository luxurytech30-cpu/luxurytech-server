const Lead = require("../models/Lead");
const {
  normalizeIsraeliPhone,
  sendNewQualificationResponse,
  sendAdminTextMessage,
  describeWhatsAppError,
  QUALIFICATION_ANSWERS,
} = require("../services/whatsapp.service");
const {
  claimMessage,
  releaseMessage,
} = require("../services/forwardedMessageStore.service");
const verifySignature = require("../utils/verifyMetaSignature");

function verifyWebhook(req, res) {
  try {
    const verifyToken =
      process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || process.env.META_VERIFY_TOKEN;
    if (
      req.query["hub.mode"] === "subscribe" &&
      req.query["hub.verify_token"] === verifyToken
    ) {
      console.log("whatsapp webhook verified");
      return res.status(200).send(req.query["hub.challenge"]);
    }
    return res.sendStatus(403);
  } catch (error) {
    console.error("WhatsApp webhook verification error:", error.message);
    return res.sendStatus(403);
  }
}

function receiveWebhook(req, res) {
  try {
    const signatureValid = verifySignature(
      req.rawBody,
      req.get("x-hub-signature-256"),
      process.env.META_WHATSAPP_APP_SECRET,
    );
    if (!signatureValid) {
      // A silent 403 here is indistinguishable from "Meta never called us at
      // all" in the logs — log the reason so a bad/missing
      // META_WHATSAPP_APP_SECRET is obvious instead of a total mystery.
      console.warn(
        "[WHATSAPP] Webhook signature verification failed — check META_WHATSAPP_APP_SECRET matches the App Secret of the Meta App that owns this WhatsApp Business Account (not META_APP_SECRET, which is for the separate Lead Ads app)",
        {
          hasSignatureHeader: Boolean(req.get("x-hub-signature-256")),
          hasSecretConfigured: Boolean(process.env.META_WHATSAPP_APP_SECRET),
        },
      );
      return res.sendStatus(403);
    }
    if (req.body?.object !== "whatsapp_business_account") {
      return res.sendStatus(404);
    }
    console.log("[WHATSAPP] Webhook received", {
      receivedAt: new Date().toISOString(),
      entries: Array.isArray(req.body.entry) ? req.body.entry.length : 0,
    });
    res.sendStatus(200);
    setImmediate(() => processPayload(req.body));
  } catch (error) {
    console.error("Malformed WhatsApp webhook:", error.message);
    if (!res.headersSent) res.sendStatus(200);
  }
}

// Dev/staging-only diagnostic endpoint: skips Meta's HMAC signature check in
// favor of a simple shared bearer token, so the inbound-processing logic can
// be tested directly (e.g. from Postman) without fighting webhook-signing
// tooling. Requires DEV_TEST_WEBHOOK_TOKEN to be set — unset means disabled.
function receiveTestWebhook(req, res) {
  const expectedToken = process.env.DEV_TEST_WEBHOOK_TOKEN;
  const authorization = req.get("authorization");

  if (!expectedToken || authorization !== `Bearer ${expectedToken}`) {
    return res.sendStatus(403);
  }

  res.sendStatus(200);
  setImmediate(() => processPayload(req.body));
}

async function processPayload(payload) {
  for (const entry of payload.entry || []) {
    for (const change of entry.changes || []) {
      // Delivery/read receipts arrive as change.value.statuses — intentionally ignored.
      if (change?.field !== "messages") continue;
      const messages = change.value?.messages || [];
      for (const message of messages) {
        try {
          await processInboundMessage(message);
        } catch (error) {
          console.error(
            "Inbound WhatsApp message processing failed:",
            error.response?.data || error.message,
          );
        }
      }
    }
  }
}

function extractMessageContent(message) {
  switch (message.type) {
    case "text":
      return message.text?.body || "";
    case "image":
    case "video":
    case "audio":
    case "document":
    case "sticker":
      return message[message.type]?.caption || `התקבל קובץ מסוג ${message.type}`;
    case "location":
      return (
        message.location?.name ||
        message.location?.address ||
        "התקבלה שיתוף מיקום"
      );
    case "button":
      return message.button?.text || "התקבל מענה לכפתור";
    case "interactive":
      return (
        message.interactive?.button_reply?.title ||
        message.interactive?.list_reply?.title ||
        "התקבל מענה אינטראקטיבי"
      );
    default:
      return `התקבלה הודעה מסוג ${message.type || "לא ידוע"}`;
  }
}

async function processInboundMessage(message) {
  const claimed = await claimMessage(message.id);
  if (!claimed) {
    console.log("inbound WhatsApp message already processed; duplicate ignored", {
      messageId: message.id,
    });
    return;
  }

  try {
    const phone = normalizeIsraeliPhone(message.from);
    let lead = null;
    if (phone) {
      const leads = await Lead.findAll();
      lead = leads.find((item) => normalizeIsraeliPhone(item.phone) === phone);
    }

    const answerKey =
      message.type === "text" ? String(message.text?.body || "").trim() : null;
    const mappedAnswer = answerKey ? QUALIFICATION_ANSWERS[answerKey] : undefined;

    // A recognized 1-4 qualification reply from a known lead — the specific,
    // templated flow. Everything else (free text, other numbers, media,
    // messages from numbers with no matching lead) falls through and is
    // still forwarded to the admin below, so nothing is silently dropped.
    if (mappedAnswer && lead) {
      await Lead.updateQualificationAnswer(lead._id, {
        raw: answerKey,
        mapped: mappedAnswer,
      });

      await sendNewQualificationResponse({
        fullName: lead.fullName,
        phone: lead.phone,
        qualificationAnswer: mappedAnswer,
      });

      console.log("[WHATSAPP] Qualification answer processed", {
        leadId: lead._id,
        phone,
        answerKey,
      });
      return;
    }

    await notifyAdminOfIncomingMessage({
      phone,
      name: lead?.fullName,
      content: extractMessageContent(message),
    });
  } catch (error) {
    await releaseMessage(message.id);
    throw error;
  }
}

async function notifyAdminOfIncomingMessage({ phone, name, content }) {
  const body = [
    "הודעה חדשה בוואטסאפ 💬",
    `שם: ${name || "לא ידוע"}`,
    `טלפון: ${phone || "לא זמין"}`,
    "",
    content || "התקבלה הודעה ללא תוכן טקסטואלי",
  ].join("\n");

  try {
    await sendAdminTextMessage({ text: body });
    console.log("[WHATSAPP] Incoming message forwarded to admin", { phone });
  } catch (error) {
    // Free-form text only delivers within Meta's 24h customer-service window
    // for the admin number — log clearly instead of throwing so a closed
    // session never breaks webhook processing.
    console.error(
      "Forwarding inbound WhatsApp message to admin failed (admin session may be closed):",
      describeWhatsAppError(error),
    );
  }
}

module.exports = { verifyWebhook, receiveWebhook, receiveTestWebhook, processPayload };

const Lead = require("../models/Lead");
const {
  fetchLeadDetails,
  fetchAdDetails,
} = require("../services/metaLead.service");
const {
  sendLeadWelcomeMessage,
  sendLeadVideos,
  sendLeadProjectPoll,
  sendLeadSchedulingQuestion,
  sendAdminNewLead,
} = require("../services/greenApi.service");
const verifySignature = require("../utils/verifyMetaSignature");
const normalizeLead = require("../utils/normalizeFacebookLead");
function verifyWebhook(req, res) {
  try {
    if (req.query["hub.mode"] === "subscribe" && req.query["hub.verify_token"] === process.env.META_VERIFY_TOKEN) {
      console.log("webhook verified");
      return res.status(200).send(req.query["hub.challenge"]);
    }
    return res.sendStatus(403);
  } catch (error) {
    console.error("Webhook verification error:", error.message);
    return res.sendStatus(403);
  }
}
function receiveWebhook(req, res) {
  try {
    if (!verifySignature(req.rawBody, req.get("x-hub-signature-256"))) return res.sendStatus(403);
    if (req.body?.object !== "page") return res.sendStatus(404);
    console.log("[META LEAD] Webhook received", {
      receivedAt: new Date().toISOString(),
      entries: Array.isArray(req.body.entry) ? req.body.entry.length : 0,
    });
    res.sendStatus(200);
    setImmediate(() => processPayload(req.body));
  } catch (error) {
    console.error("Malformed Meta webhook:", error.message);
    if (!res.headersSent) res.sendStatus(200);
  }
}
async function processPayload(payload) {
  for (const entry of payload.entry || []) {
    for (const change of entry.changes || []) {
      if (change?.field !== "leadgen" || !change.value?.leadgen_id) continue;
      try {
        console.log("[META LEAD] Processing lead", {
          leadgenId: change.value.leadgen_id,
          formId: change.value.form_id,
          adId: change.value.ad_id,
          pageId: change.value.page_id,
          webhookCreatedTime: change.value.created_time,
        });
        const rawLead = await fetchLeadDetails(change.value.leadgen_id);
        const lead = normalizeLead(rawLead, change.value);
        console.log("[META LEAD] Lead normalized", {
          leadgenId: lead.leadgenId,
          name: lead.fullName || "not provided",
          phone: lead.phone || "not provided",
          email: lead.email || "not provided",
          answerCount: Object.keys(lead.rawAnswers || {}).length,
        });
        const savedLead = await Lead.create(lead);
        console.log("[META LEAD] Lead saved", {
          leadgenId: lead.leadgenId,
          localId: savedLead._id,
        });
        notifyAdminAboutLead(savedLead);
        try {
          await sendLeadWelcomeMessage(savedLead);
          await Lead.updateStatus(savedLead._id, "whatsapp_sent");
          try {
            await sendLeadVideos(savedLead);
          } catch (videoError) {
            console.error(
              "Lead videos failed:",
              videoError.response?.data || videoError.message,
            );
          }
          try {
            await sendLeadProjectPoll(savedLead);
          } catch (pollError) {
            console.error(
              "Project poll failed:",
              pollError.response?.data || pollError.message,
            );
          }
          try {
            await sendLeadSchedulingQuestion(savedLead);
          } catch (schedulingError) {
            console.error(
              "Scheduling question failed:",
              schedulingError.response?.data || schedulingError.message,
            );
          }
          console.log("[META LEAD] Lead automation completed", {
            leadgenId: lead.leadgenId,
            phone: savedLead.phone || "fallback phone",
          });
        } catch (messageError) {
          console.error(
            "Welcome WhatsApp failed:",
            messageError.response?.data || messageError.message,
          );
        }
      } catch (error) {
        if (error?.code === 11000) {
          console.log("[META LEAD] Duplicate lead ignored", {
            leadgenId: change.value.leadgen_id,
          });
        }
        else console.error("Lead processing failed:", error.response?.data || error.message);
      }
    }
  }
}

async function notifyAdminAboutLead(lead) {
  let adDetails = null;
  try {
    adDetails = await fetchAdDetails(lead.adId);
  } catch (error) {
    console.warn(
      "Meta ad details unavailable:",
      error.response?.data || error.message,
    );
  }

  try {
    await sendAdminNewLead(lead, adDetails);
  } catch (error) {
    console.error(
      "New lead admin notification failed:",
      error.response?.data || error.message,
    );
  }
}

module.exports = { verifyWebhook, receiveWebhook, processPayload };

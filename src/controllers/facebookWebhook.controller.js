const Lead = require("../models/Lead");
const {
  fetchLeadDetails,
  fetchAdDetails,
} = require("../services/metaLead.service");
const {
  sendLeadConfirmation,
  sendProjectInterestQuestion,
  sendLeadVideoMessage,
  sendNewLeadNotification,
} = require("../services/whatsapp.service");
const verifySignature = require("../utils/verifyMetaSignature");
const normalizeLead = require("../utils/normalizeFacebookLead");

const LEAD_VIDEO_ENABLED =
  process.env.LEAD_VIDEO_ENABLED?.toLowerCase() === "true";
const FALLBACK_TEXT = "לא זמין";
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
        await runLeadAutomation(savedLead);
        console.log("[META LEAD] Lead automation completed", {
          leadgenId: lead.leadgenId,
          phone: savedLead.phone || "not provided",
        });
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

async function runLeadAutomation(lead) {
  // Each send is isolated — a failure in one step must not block the others.

  try {
    await sendLeadConfirmation({ to: lead.phone, fullName: lead.fullName });
  } catch (error) {
    console.error(
      "lead_confirmation failed:",
      error.errorUserMsg || error.message,
      error.fbtraceId ? `(fbtrace_id: ${error.fbtraceId})` : "",
    );
  }

  try {
    let adDetails = null;
    try {
      adDetails = await fetchAdDetails(lead.adId);
    } catch (adError) {
      console.warn(
        "Meta ad details unavailable:",
        adError.response?.data || adError.message,
      );
    }

    const answers = Object.entries(lead.rawAnswers || {})
      .map(([question, answer]) => `${question}: ${answer || FALLBACK_TEXT}`)
      .join(" | ");

    await sendNewLeadNotification({
      fullName: lead.fullName,
      phone: lead.phone,
      email: lead.email,
      campaignName: adDetails?.campaign?.name,
      adName: adDetails?.name,
      formName: lead.formId,
      answers,
    });
  } catch (error) {
    console.error(
      "new_lead_notification failed:",
      error.errorUserMsg || error.message,
      error.fbtraceId ? `(fbtrace_id: ${error.fbtraceId})` : "",
    );
  }

  try {
    await sendProjectInterestQuestion({ to: lead.phone });
  } catch (error) {
    console.error(
      "project_interest_question failed:",
      error.errorUserMsg || error.message,
      error.fbtraceId ? `(fbtrace_id: ${error.fbtraceId})` : "",
    );
  }

  if (LEAD_VIDEO_ENABLED) {
    // Same approved template, sent once per video — no second template
    // approval required. Each send is isolated so one bad link doesn't
    // block the other video.
    const videoUrls = [process.env.LEAD_VIDEO_URL, process.env.LEAD_VIDEO_URL_2].filter(
      Boolean,
    );
    for (const videoUrl of videoUrls) {
      try {
        await sendLeadVideoMessage({ to: lead.phone, videoUrl });
      } catch (error) {
        console.error(
          "lead_video_message_1 failed:",
          videoUrl,
          error.errorUserMsg || error.message,
          error.fbtraceId ? `(fbtrace_id: ${error.fbtraceId})` : "",
        );
      }
    }
  }
}

module.exports = { verifyWebhook, receiveWebhook, processPayload, runLeadAutomation };

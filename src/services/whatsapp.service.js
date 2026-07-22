const axios = require("axios");

const GRAPH_VERSION = process.env.META_GRAPH_API_VERSION || "v25.0";
const REQUEST_TIMEOUT_MS = 15000;
const FALLBACK_TEXT = "לא זמין";

const QUALIFICATION_ANSWERS = {
  "1": "אני יודע מה אני צריך ומוכן להשקיע, מחפש מישהו מקצועי",
  "2": "מחפש פתרון זול וכמה שפחות השקעה",
  "3": "רוצה להבין קודם מה מתאים לעסק שלי",
  "4": "רק בודק הצעה כרגע",
};

function normalizeIsraeliPhone(value) {
  if (value === undefined || value === null) return null;
  let phone = String(value).replace(/\D/g, "");
  if (phone.startsWith("00")) phone = phone.slice(2);
  if (phone.startsWith("0")) phone = `972${phone.slice(1)}`;
  if (!phone.startsWith("972") || phone.length < 11 || phone.length > 13) {
    return null;
  }
  return phone;
}

function assertConfigured() {
  const missing = [];
  if (!process.env.META_WHATSAPP_PHONE_NUMBER_ID) {
    missing.push("META_WHATSAPP_PHONE_NUMBER_ID");
  }
  if (!process.env.META_WHATSAPP_ACCESS_TOKEN) {
    missing.push("META_WHATSAPP_ACCESS_TOKEN");
  }
  if (missing.length > 0) {
    throw new Error(
      `WhatsApp Cloud API is not configured. Missing env var(s): ${missing.join(", ")}`,
    );
  }
}

function buildMetaError(error, context) {
  const metaError = error.response?.data?.error;
  const wrapped = new Error(
    metaError?.message || error.message || "WhatsApp Cloud API request failed",
  );
  wrapped.isWhatsAppApiError = true;
  wrapped.context = context;
  wrapped.httpStatus = error.response?.status ?? null;
  wrapped.code = metaError?.code ?? null;
  wrapped.errorSubcode = metaError?.error_subcode ?? null;
  wrapped.errorUserTitle = metaError?.error_user_title ?? null;
  wrapped.errorUserMsg = metaError?.error_user_msg ?? null;
  wrapped.fbtraceId = metaError?.fbtrace_id ?? null;
  return wrapped;
}

// Pulls the useful diagnostic fields off an error thrown by this service into
// a plain object safe to pass straight to console.error — never includes the
// access token.
function describeWhatsAppError(error) {
  if (!error?.isWhatsAppApiError) {
    return { message: error?.message || String(error) };
  }
  return {
    message: error.message,
    httpStatus: error.httpStatus,
    code: error.code,
    errorSubcode: error.errorSubcode,
    errorUserTitle: error.errorUserTitle,
    errorUserMsg: error.errorUserMsg,
    fbtraceId: error.fbtraceId,
    context: error.context,
  };
}

async function sendTemplateMessage({
  to,
  templateName,
  languageCode = "he",
  bodyParameters = [],
  headerVideoUrl,
  headerVideoId,
}) {
  assertConfigured();
  if (!templateName) throw new Error("templateName is required");

  const recipient = normalizeIsraeliPhone(to);
  if (!recipient) {
    throw new Error(`Invalid destination phone number: ${to}`);
  }

  const components = [];

  if (headerVideoUrl || headerVideoId) {
    components.push({
      type: "header",
      parameters: [
        {
          type: "video",
          video: headerVideoId ? { id: headerVideoId } : { link: headerVideoUrl },
        },
      ],
    });
  }

  if (Array.isArray(bodyParameters) && bodyParameters.length > 0) {
    components.push({
      type: "body",
      parameters: bodyParameters.map((value) => ({
        type: "text",
        text: String(value ?? ""),
      })),
    });
  }

  const payload = {
    messaging_product: "whatsapp",
    to: recipient,
    type: "template",
    template: {
      name: templateName,
      language: { code: languageCode },
      ...(components.length > 0 && { components }),
    },
  };

  if (process.env.NODE_ENV !== "production") {
    console.log("[WhatsApp] sending template", {
      templateName,
      to: recipient,
      bodyParameterCount: bodyParameters.length,
      hasHeaderVideo: Boolean(headerVideoUrl || headerVideoId),
    });
  }

  const phoneNumberId = process.env.META_WHATSAPP_PHONE_NUMBER_ID;

  try {
    const response = await axios.post(
      `https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`,
      payload,
      {
        timeout: REQUEST_TIMEOUT_MS,
        headers: {
          Authorization: `Bearer ${process.env.META_WHATSAPP_ACCESS_TOKEN}`,
          "Content-Type": "application/json",
        },
      },
    );

    const contact = response.data?.contacts?.[0];
    const message = response.data?.messages?.[0];

    if (process.env.NODE_ENV !== "production") {
      console.log("[WhatsApp] template sent", {
        templateName,
        to: recipient,
        messageId: message?.id || null,
        waId: contact?.wa_id || null,
      });
    }

    return {
      messageId: message?.id || null,
      waId: contact?.wa_id || recipient,
      status: message?.message_status || null,
    };
  } catch (error) {
    throw buildMetaError(error, { templateName, to: recipient });
  }
}

async function sendLeadConfirmation({ to, fullName }) {
  return sendTemplateMessage({
    to,
    templateName: "lead_confirmation",
    bodyParameters: [fullName || FALLBACK_TEXT],
  });
}

async function sendProjectInterestQuestion({ to }) {
  return sendTemplateMessage({
    to,
    templateName: "project_interest_question",
  });
}

async function sendLeadVideoMessage({ to, videoUrl, videoId }) {
  if (!videoUrl && !videoId) {
    throw new Error("sendLeadVideoMessage requires videoUrl or videoId");
  }
  return sendTemplateMessage({
    to,
    templateName: "lead_video_message_1",
    headerVideoUrl: videoUrl,
    headerVideoId: videoId,
  });
}

async function sendNewLeadNotification({
  fullName,
  phone,
  email,
  campaignName,
  adName,
  formName,
  answers,
  adminPhone,
}) {
  const to = adminPhone || process.env.WHATSAPP_ADMIN_PHONE;
  return sendTemplateMessage({
    to,
    templateName: "new_lead_notification",
    bodyParameters: [
      fullName || FALLBACK_TEXT,
      phone || FALLBACK_TEXT,
      email || FALLBACK_TEXT,
      campaignName || FALLBACK_TEXT,
      adName || FALLBACK_TEXT,
      formName || FALLBACK_TEXT,
      answers || FALLBACK_TEXT,
    ],
  });
}

async function sendNewQualificationResponse({
  fullName,
  phone,
  qualificationAnswer,
  adminPhone,
}) {
  const to = adminPhone || process.env.WHATSAPP_ADMIN_PHONE;
  return sendTemplateMessage({
    to,
    templateName: "new_qualification_response",
    bodyParameters: [
      fullName || FALLBACK_TEXT,
      phone || FALLBACK_TEXT,
      qualificationAnswer || FALLBACK_TEXT,
    ],
  });
}

// Free-form text (not a template). Meta only delivers this to a recipient who
// has messaged the business number within the last 24 hours (the WhatsApp
// "customer service window"). Used for best-effort admin alerts about inbound
// messages; if the admin's session is closed the send throws and is logged,
// but never crashes the caller.
async function sendAdminTextMessage({ text, adminPhone }) {
  assertConfigured();
  const recipient = normalizeIsraeliPhone(adminPhone || process.env.WHATSAPP_ADMIN_PHONE);
  if (!recipient) {
    throw new Error("Invalid or missing WHATSAPP_ADMIN_PHONE");
  }

  const payload = {
    messaging_product: "whatsapp",
    to: recipient,
    type: "text",
    text: { body: String(text || "").slice(0, 4096), preview_url: false },
  };

  if (process.env.NODE_ENV !== "production") {
    console.log("[WhatsApp] sending free-form text to admin", { to: recipient });
  }

  const phoneNumberId = process.env.META_WHATSAPP_PHONE_NUMBER_ID;

  try {
    const response = await axios.post(
      `https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`,
      payload,
      {
        timeout: REQUEST_TIMEOUT_MS,
        headers: {
          Authorization: `Bearer ${process.env.META_WHATSAPP_ACCESS_TOKEN}`,
          "Content-Type": "application/json",
        },
      },
    );

    const message = response.data?.messages?.[0];
    return {
      messageId: message?.id || null,
      waId: recipient,
      status: message?.message_status || null,
    };
  } catch (error) {
    throw buildMetaError(error, { action: "sendAdminTextMessage", to: recipient });
  }
}

async function fetchApprovedTemplates() {
  assertConfigured();
  const wabaId = process.env.META_WHATSAPP_WABA_ID;
  if (!wabaId) throw new Error("META_WHATSAPP_WABA_ID is not configured");

  try {
    const response = await axios.get(
      `https://graph.facebook.com/${GRAPH_VERSION}/${wabaId}/message_templates`,
      {
        timeout: REQUEST_TIMEOUT_MS,
        headers: {
          Authorization: `Bearer ${process.env.META_WHATSAPP_ACCESS_TOKEN}`,
        },
        params: { limit: 100 },
      },
    );
    return response.data?.data || [];
  } catch (error) {
    throw buildMetaError(error, { action: "fetchApprovedTemplates" });
  }
}

module.exports = {
  normalizeIsraeliPhone,
  describeWhatsAppError,
  sendTemplateMessage,
  sendLeadConfirmation,
  sendProjectInterestQuestion,
  sendLeadVideoMessage,
  sendNewLeadNotification,
  sendNewQualificationResponse,
  sendAdminTextMessage,
  fetchApprovedTemplates,
  QUALIFICATION_ANSWERS,
};

const axios = require("axios");

function normalizeWhatsAppPhone(value) {
  let phone = String(value || "").replace(/\D/g, "");
  if (phone.startsWith("00")) phone = phone.slice(2);
  if (phone.startsWith("0")) phone = `972${phone.slice(1)}`;
  if (!phone.startsWith("972") || phone.length < 11 || phone.length > 13) {
    return null;
  }
  return phone;
}

async function sendLeadWelcomeMessage(lead) {
  const instanceId = process.env.GREEN_API_INSTANCE_ID;
  const token = process.env.GREEN_API_TOKEN;
  const apiBase = (process.env.GREEN_API_BASE_URL || "https://api.green-api.com")
    .replace(/\/$/, "");
  const fallbackPhone = process.env.LEAD_FALLBACK_PHONE || "0543596761";
  const phone =
    normalizeWhatsAppPhone(lead.phone) ||
    normalizeWhatsAppPhone(fallbackPhone);

  if (!instanceId || !token) {
    throw new Error("Green API credentials are not configured");
  }
  if (!phone) {
    throw new Error("Lead and fallback phone numbers are invalid");
  }

  const greeting = lead.fullName ? `שלום ${lead.fullName},` : "שלום,";
  const message = [
    greeting,
    "תודה שהשארת פרטים!",
    "קיבלנו את הפנייה שלך וניצור איתך קשר בהקדם.",
    "צוות Luxury Tech",
  ].join("\n");

  await axios.post(
    `${apiBase}/waInstance${instanceId}/sendMessage/${token}`,
    { chatId: `${phone}@c.us`, message },
    { timeout: 15000 },
  );

  console.log(
    `welcome WhatsApp sent to ${phone}${lead.phone ? "" : " (fallback)"}`,
  );
  return phone;
}

module.exports = { normalizeWhatsAppPhone, sendLeadWelcomeMessage };

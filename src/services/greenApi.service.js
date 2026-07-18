const axios = require("axios");
const fs = require("fs");
const path = require("path");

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

  const greeting = lead.fullName ? `היי ${lead.fullName}, כאן Luxury Tech 👋` : "היי, כאן Luxury Tech 👋";
  const message = [
    greeting,
    "תודה שהשארת פרטים. קיבלנו את הפנייה שלך ונחזור אליך בהקדם כדי להבין איזה פתרון דיגיטלי מתאים לעסק שלך.",
  ].join("\n");
  const websiteUrl = "https://www.luxurytech.org/";
  const requestOptions = { timeout: 15000 };

  try {
    await axios.post(
      `${apiBase}/waInstance${instanceId}/sendInteractiveButtons/${token}`,
      {
        chatId: `${phone}@c.us`,
        body: message,
        buttons: [
          {
            type: "url",
            buttonId: "view_website",
            buttonText: "לצפייה",
            url: websiteUrl,
          },
        ],
      },
      requestOptions,
    );
  } catch (buttonError) {
    console.warn(
      "Interactive WhatsApp button failed; sending a standard link message:",
      buttonError.response?.data || buttonError.message,
    );
    await axios.post(
      `${apiBase}/waInstance${instanceId}/sendMessage/${token}`,
      { chatId: `${phone}@c.us`, message: `${message}\n${websiteUrl}` },
      requestOptions,
    );
  }

  console.log(
    `welcome WhatsApp sent to ${phone}${lead.phone ? "" : " (fallback)"}`,
  );
  return phone;
}

const LEAD_VIDEOS = [
  { file: "royal group system.mp4", name: "royal_group_system.mp4" },
  { file: "Lord.mp4", name: "Lord.mp4" },
];

async function sendWhatsAppFile(phone, filePath, fileName) {
  const instanceId = process.env.GREEN_API_INSTANCE_ID;
  const token = process.env.GREEN_API_TOKEN;
  const apiBase = (process.env.GREEN_API_BASE_URL || "https://api.green-api.com")
    .replace(/\/$/, "");

  if (!instanceId || !token) {
    throw new Error("Green API credentials are not configured");
  }

  const fileBuffer = fs.readFileSync(filePath);
  const formData = new FormData();
  formData.append("chatId", `${phone}@c.us`);
  formData.append("file", new Blob([fileBuffer]), fileName);

  await axios.post(
    `${apiBase}/waInstance${instanceId}/sendFileByUpload/${token}`,
    formData,
    { timeout: 120000 },
  );
}

async function sendLeadVideos(lead) {
  const fallbackPhone = process.env.LEAD_FALLBACK_PHONE || "0543596761";
  const phone =
    normalizeWhatsAppPhone(lead.phone) ||
    normalizeWhatsAppPhone(fallbackPhone);

  if (!phone) {
    throw new Error("Lead and fallback phone numbers are invalid");
  }

  for (const video of LEAD_VIDEOS) {
    const filePath = path.join(__dirname, "..", "assets", video.file);
    await sendWhatsAppFile(phone, filePath, video.name);
    console.log(`video sent to ${phone}: ${video.name}`);
  }
}

async function sendLeadProjectPoll(lead) {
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

  await axios.post(
    `${apiBase}/waInstance${instanceId}/sendPoll/${token}`,
    {
      chatId: `${phone}@c.us`,
      message: "באיזה כיוון אתה נמצא כרגע לגבי הפרויקט?",
      options: [
        {
          optionName:
            "אני יודע מה אני צריך ומוכן להשקיע, מחפש מישהו מקצועי",
        },
        { optionName: "מחפש פתרון קל וכמה שפחות השקעה" },
        { optionName: "רוצה להבין קודם מה מתאים לעסק שלי" },
        { optionName: "רק בודק הצעה כרגע" },
      ],
      multipleAnswers: false,
    },
    { timeout: 15000 },
  );

  console.log(`project poll sent to ${phone}`);
}

async function sendLeadSchedulingQuestion(lead) {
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

  await axios.post(
    `${apiBase}/waInstance${instanceId}/sendMessage/${token}`,
    { chatId: `${phone}@c.us`, message: "מתי נוח לחזור אליכם ?" },
    { timeout: 15000 },
  );

  console.log(`scheduling question sent to ${phone}`);
}

async function sendPollThankYou(chatId) {
  const instanceId = process.env.GREEN_API_INSTANCE_ID;
  const token = process.env.GREEN_API_TOKEN;
  const apiBase = (process.env.GREEN_API_BASE_URL || "https://api.green-api.com")
    .replace(/\/$/, "");
  const phone = normalizeWhatsAppPhone(String(chatId || "").split("@")[0]);

  if (!instanceId || !token) {
    throw new Error("Green API credentials are not configured");
  }
  if (!phone) {
    throw new Error("Poll voter phone number is invalid");
  }

  await axios.post(
    `${apiBase}/waInstance${instanceId}/sendMessage/${token}`,
    {
      chatId: `${phone}@c.us`,
      message:
        "תודה על המענה 🙏\nנציג שלנו ייצור איתך קשר בהקדם האפשרי.",
    },
    { timeout: 15000 },
  );

  console.log(`poll thank-you sent to ${phone}`);
}

async function sendAdminPollAnswer({ name, phone, answers }) {
  const instanceId = process.env.GREEN_API_INSTANCE_ID;
  const token = process.env.GREEN_API_TOKEN;
  const apiBase = (process.env.GREEN_API_BASE_URL || "https://api.green-api.com")
    .replace(/\/$/, "");
  const adminPhone = normalizeWhatsAppPhone(
    process.env.ADMIN_NOTIFICATION_PHONE ||
      process.env.LEAD_FALLBACK_PHONE ||
      "0543596761",
  );

  if (!instanceId || !token) {
    throw new Error("Green API credentials are not configured");
  }
  if (!adminPhone) {
    throw new Error("Admin phone number is invalid");
  }

  const message = [
    "מענה חדש לסקר 📋",
    `שם: ${name || "לא צוין"}`,
    `טלפון: ${phone || "לא צוין"}`,
    `תשובה: ${answers.join(", ") || "לא זוהתה"}`,
  ].join("\n");

  await axios.post(
    `${apiBase}/waInstance${instanceId}/sendMessage/${token}`,
    { chatId: `${adminPhone}@c.us`, message },
    { timeout: 15000 },
  );

  console.log(`poll answer notification sent to admin ${adminPhone}`);
}

async function sendAdminNewLead(lead, adDetails = null) {
  const instanceId = process.env.GREEN_API_INSTANCE_ID;
  const token = process.env.GREEN_API_TOKEN;
  const apiBase = (process.env.GREEN_API_BASE_URL || "https://api.green-api.com")
    .replace(/\/$/, "");
  const adminPhone = normalizeWhatsAppPhone(
    process.env.ADMIN_NOTIFICATION_PHONE ||
      process.env.LEAD_FALLBACK_PHONE ||
      "0543596761",
  );

  if (!instanceId || !token) {
    throw new Error("Green API credentials are not configured");
  }
  if (!adminPhone) {
    throw new Error("Admin phone number is invalid");
  }

  const answers = Object.entries(lead.rawAnswers || {}).map(
    ([question, answer]) => `• ${question}: ${answer || "לא צוין"}`,
  );
  const message = [
    "ליד חדש התקבל 📥",
    `שם: ${lead.fullName || "לא צוין"}`,
    `טלפון: ${lead.phone || "לא צוין"}`,
    `אימייל: ${lead.email || "לא צוין"}`,
    "",
    "מקור:",
    `מודעה: ${adDetails?.name || "שם המודעה לא זמין"}`,
    `Ad ID: ${lead.adId || "לא זמין"}`,
    `קמפיין: ${adDetails?.campaign?.name || "לא זמין"}`,
    `Ad Set: ${adDetails?.adset?.name || "לא זמין"}`,
    `Form ID: ${lead.formId || "לא זמין"}`,
    `Page ID: ${lead.pageId || "לא זמין"}`,
    "",
    "תשובות הטופס:",
    ...(answers.length ? answers : ["לא התקבלו תשובות"]),
  ].join("\n");

  await axios.post(
    `${apiBase}/waInstance${instanceId}/sendMessage/${token}`,
    {
      chatId: `${adminPhone}@c.us`,
      message: message.slice(0, 4000),
    },
    { timeout: 15000 },
  );

  console.log(`new lead notification sent to admin ${adminPhone}`);
}

async function sendAdminIncomingMessage({ name, phone, type, content }) {
  const instanceId = process.env.GREEN_API_INSTANCE_ID;
  const token = process.env.GREEN_API_TOKEN;
  const apiBase = (process.env.GREEN_API_BASE_URL || "https://api.green-api.com")
    .replace(/\/$/, "");
  const adminPhone = normalizeWhatsAppPhone(
    process.env.ADMIN_NOTIFICATION_PHONE ||
      process.env.LEAD_FALLBACK_PHONE ||
      "0543596761",
  );

  if (!instanceId || !token) {
    throw new Error("Green API credentials are not configured");
  }
  if (!adminPhone) {
    throw new Error("Admin phone number is invalid");
  }

  const message = [
    "הודעת WhatsApp חדשה 💬",
    `שם: ${name || "לא צוין"}`,
    `טלפון: ${phone || "לא צוין"}`,
    `סוג: ${type || "לא ידוע"}`,
    "",
    content || "התקבלה הודעה ללא תוכן טקסטואלי",
  ].join("\n");

  await axios.post(
    `${apiBase}/waInstance${instanceId}/sendMessage/${token}`,
    {
      chatId: `${adminPhone}@c.us`,
      message: message.slice(0, 4000),
    },
    { timeout: 15000 },
  );

  console.log(`incoming WhatsApp forwarded to admin ${adminPhone}`);
}

module.exports = {
  normalizeWhatsAppPhone,
  sendLeadWelcomeMessage,
  sendLeadVideos,
  sendLeadProjectPoll,
  sendLeadSchedulingQuestion,
  sendPollThankYou,
  sendAdminPollAnswer,
  sendAdminNewLead,
  sendAdminIncomingMessage,
};

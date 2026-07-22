#!/usr/bin/env node
// Development-only sender: tests one approved WhatsApp template at a time.
// Usage: npm run test:whatsapp-template -- <templateName>
require("dotenv").config();

const {
  sendLeadConfirmation,
  sendProjectInterestQuestion,
  sendLeadVideoMessage,
  sendNewLeadNotification,
  sendNewQualificationResponse,
  fetchApprovedTemplates,
} = require("../src/services/whatsapp.service");

const SAMPLE_LEAD = {
  fullName: "Helal Ali",
  phone: "0543596761",
  email: "helal@example.com",
  campaignName: "Custom Management System Campaign",
  adName: "CRM Video Ad 1",
  formName: "Management System Lead Form",
  answers: "תקציב: 15,000 ₪ | מוכן להתחיל: כן",
  qualificationAnswer: "אני יודע מה אני צריך ומוכן להשקיע, מחפש מישהו מקצועי",
};

function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

const TEMPLATES = {
  lead_confirmation: {
    recipientEnv: "WHATSAPP_TEST_PHONE",
    expectedBodyParams: 1,
    expectsVideoHeader: false,
    run: () =>
      sendLeadConfirmation({
        to: requireEnv("WHATSAPP_TEST_PHONE"),
        fullName: SAMPLE_LEAD.fullName,
      }),
  },
  project_interest_question: {
    recipientEnv: "WHATSAPP_TEST_PHONE",
    expectedBodyParams: 0,
    expectsVideoHeader: false,
    run: () => sendProjectInterestQuestion({ to: requireEnv("WHATSAPP_TEST_PHONE") }),
  },
  lead_video_message_1: {
    recipientEnv: "WHATSAPP_TEST_PHONE",
    expectedBodyParams: 0,
    expectsVideoHeader: true,
    // Same approved template used for both lead videos — pass "2" as a third
    // CLI arg to test LEAD_VIDEO_URL_2 instead of LEAD_VIDEO_URL, e.g.:
    //   npm run test:whatsapp-template -- lead_video_message_1 2
    run: () =>
      sendLeadVideoMessage({
        to: requireEnv("WHATSAPP_TEST_PHONE"),
        videoUrl: requireEnv(process.argv[3] === "2" ? "LEAD_VIDEO_URL_2" : "LEAD_VIDEO_URL"),
      }),
  },
  new_lead_notification: {
    recipientEnv: "WHATSAPP_ADMIN_PHONE",
    expectedBodyParams: 7,
    expectsVideoHeader: false,
    run: () =>
      sendNewLeadNotification({
        ...SAMPLE_LEAD,
        adminPhone: requireEnv("WHATSAPP_ADMIN_PHONE"),
      }),
  },
  new_qualification_response: {
    recipientEnv: "WHATSAPP_ADMIN_PHONE",
    expectedBodyParams: 3,
    expectsVideoHeader: false,
    run: () =>
      sendNewQualificationResponse({
        fullName: SAMPLE_LEAD.fullName,
        phone: SAMPLE_LEAD.phone,
        qualificationAnswer: SAMPLE_LEAD.qualificationAnswer,
        adminPhone: requireEnv("WHATSAPP_ADMIN_PHONE"),
      }),
  },
};

async function verifyTemplateShape(templateName, expected) {
  try {
    const templates = await fetchApprovedTemplates();
    const match = templates.find(
      (tpl) => tpl.name === templateName && tpl.language === "he",
    );
    if (!match) {
      console.warn(
        `  [warn] No approved "he" template named "${templateName}" found on the WABA — skipping shape check.`,
      );
      return;
    }

    const bodyComponent = (match.components || []).find((c) => c.type === "BODY");
    const actualBodyParams = (bodyComponent?.text?.match(/\{\{\d+\}\}/g) || []).length;
    const headerComponent = (match.components || []).find((c) => c.type === "HEADER");
    const actualHasVideoHeader = headerComponent?.format === "VIDEO";

    if (actualBodyParams !== expected.expectedBodyParams) {
      console.warn(
        `  [MISMATCH] "${templateName}" has ${actualBodyParams} body parameter(s) on Meta, but this integration sends ${expected.expectedBodyParams}.`,
      );
    }
    if (Boolean(actualHasVideoHeader) !== Boolean(expected.expectsVideoHeader)) {
      console.warn(
        `  [MISMATCH] "${templateName}" video-header expectation differs from the approved template.`,
      );
    }
  } catch (error) {
    console.warn(`  [warn] Could not verify template shape against Meta: ${error.message}`);
  }
}

async function main() {
  const templateName = process.argv[2];
  const config = TEMPLATES[templateName];

  if (!templateName || !config) {
    console.error(
      [
        "Usage: npm run test:whatsapp-template -- <templateName>",
        "",
        "Supported names:",
        ...Object.keys(TEMPLATES).map((name) => `  - ${name}`),
      ].join("\n"),
    );
    process.exit(1);
    return;
  }

  console.log(`Testing template "${templateName}" (recipient: ${config.recipientEnv})...`);
  await verifyTemplateShape(templateName, config);

  try {
    const result = await config.run();
    console.log("Sent successfully:", result);
  } catch (error) {
    console.error("Send failed:", {
      message: error.message,
      code: error.code,
      errorSubcode: error.errorSubcode,
      errorUserTitle: error.errorUserTitle,
      errorUserMsg: error.errorUserMsg,
      fbtraceId: error.fbtraceId,
    });
    process.exit(1);
  }
}

main();

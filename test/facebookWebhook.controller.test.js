const test = require("node:test");
const assert = require("node:assert/strict");
const axios = require("axios");

test("runLeadAutomation sends the customer-facing templates in order: welcome, video 1, video 2, question", async () => {
  process.env.META_WHATSAPP_PHONE_NUMBER_ID = "1165486109988466";
  process.env.META_WHATSAPP_ACCESS_TOKEN = "test-token";
  process.env.META_GRAPH_API_VERSION = "v25.0";
  process.env.WHATSAPP_ADMIN_PHONE = "972541111111";
  process.env.LEAD_VIDEO_ENABLED = "true";
  process.env.LEAD_VIDEO_URL = "https://example.com/videos/one.mp4";
  process.env.LEAD_VIDEO_URL_2 = "https://example.com/videos/two.mp4";

  const controller = require("../src/controllers/facebookWebhook.controller");

  const original = axios.post;
  const customerSendOrder = [];
  axios.post = async (_url, payload) => {
    if (payload.to === "972525555555") customerSendOrder.push(payload.template.name);
    return {
      data: { messages: [{ id: "wamid.out" }], contacts: [{ wa_id: payload.to }] },
    };
  };

  try {
    await controller.runLeadAutomation({
      phone: "0525555555",
      fullName: "Helal Ali",
      rawAnswers: {},
    });

    assert.deepEqual(customerSendOrder, [
      "lead_confirmation",
      "lead_video_message_1",
      "lead_video_message_1",
      "project_interest_question",
    ]);
  } finally {
    axios.post = original;
    delete process.env.LEAD_VIDEO_ENABLED;
    delete process.env.LEAD_VIDEO_URL;
    delete process.env.LEAD_VIDEO_URL_2;
  }
});

test("runLeadAutomation sends lead_video_message_1 once per configured video URL", async () => {
  process.env.META_WHATSAPP_PHONE_NUMBER_ID = "1165486109988466";
  process.env.META_WHATSAPP_ACCESS_TOKEN = "test-token";
  process.env.META_GRAPH_API_VERSION = "v25.0";
  process.env.WHATSAPP_ADMIN_PHONE = "972541111111";
  process.env.LEAD_VIDEO_ENABLED = "true";
  process.env.LEAD_VIDEO_URL = "https://example.com/videos/one.mp4";
  process.env.LEAD_VIDEO_URL_2 = "https://example.com/videos/two.mp4";

  const controller = require("../src/controllers/facebookWebhook.controller");

  const original = axios.post;
  const templateSends = [];
  axios.post = async (_url, payload) => {
    templateSends.push(payload);
    return {
      data: { messages: [{ id: "wamid.out" }], contacts: [{ wa_id: "972525555555" }] },
    };
  };

  try {
    await controller.runLeadAutomation({
      phone: "0525555555",
      fullName: "Helal Ali",
      rawAnswers: {},
    });

    const videoSends = templateSends.filter(
      (payload) => payload.template.name === "lead_video_message_1",
    );
    assert.equal(videoSends.length, 2);
    assert.deepEqual(
      videoSends.map((payload) => payload.template.components[0].parameters[0].video.link),
      ["https://example.com/videos/one.mp4", "https://example.com/videos/two.mp4"],
    );
  } finally {
    axios.post = original;
    delete process.env.LEAD_VIDEO_ENABLED;
    delete process.env.LEAD_VIDEO_URL;
    delete process.env.LEAD_VIDEO_URL_2;
  }
});

test("runLeadAutomation still sends the second video if the first one fails", async () => {
  process.env.META_WHATSAPP_PHONE_NUMBER_ID = "1165486109988466";
  process.env.META_WHATSAPP_ACCESS_TOKEN = "test-token";
  process.env.META_GRAPH_API_VERSION = "v25.0";
  process.env.WHATSAPP_ADMIN_PHONE = "972541111111";
  process.env.LEAD_VIDEO_ENABLED = "true";
  process.env.LEAD_VIDEO_URL = "https://example.com/videos/broken.mp4";
  process.env.LEAD_VIDEO_URL_2 = "https://example.com/videos/two.mp4";

  const controller = require("../src/controllers/facebookWebhook.controller");

  const original = axios.post;
  const videoLinksAttempted = [];
  axios.post = async (_url, payload) => {
    if (payload.template.name === "lead_video_message_1") {
      const link = payload.template.components[0].parameters[0].video.link;
      videoLinksAttempted.push(link);
      if (link.includes("broken")) {
        const error = new Error("Request failed with status code 400");
        error.response = { status: 400, data: { error: { message: "media fetch failed", code: 131053 } } };
        throw error;
      }
    }
    return {
      data: { messages: [{ id: "wamid.out" }], contacts: [{ wa_id: "972525555555" }] },
    };
  };

  try {
    await assert.doesNotReject(() =>
      controller.runLeadAutomation({ phone: "0525555555", fullName: "Helal Ali", rawAnswers: {} }),
    );
    assert.deepEqual(videoLinksAttempted, [
      "https://example.com/videos/broken.mp4",
      "https://example.com/videos/two.mp4",
    ]);
  } finally {
    axios.post = original;
    delete process.env.LEAD_VIDEO_ENABLED;
    delete process.env.LEAD_VIDEO_URL;
    delete process.env.LEAD_VIDEO_URL_2;
  }
});

test("runLeadAutomation routes customer-facing sends to WHATSAPP_ADMIN_PHONE when the lead phone is dummy/invalid test data", async () => {
  process.env.META_WHATSAPP_PHONE_NUMBER_ID = "1165486109988466";
  process.env.META_WHATSAPP_ACCESS_TOKEN = "test-token";
  process.env.META_GRAPH_API_VERSION = "v25.0";
  process.env.WHATSAPP_ADMIN_PHONE = "972543596761";

  const controller = require("../src/controllers/facebookWebhook.controller");

  const original = axios.post;
  const sends = [];
  axios.post = async (_url, payload) => {
    sends.push(payload);
    return {
      data: { messages: [{ id: "wamid.out" }], contacts: [{ wa_id: payload.to }] },
    };
  };

  try {
    await controller.runLeadAutomation({
      phone: "1234567890", // Meta Lead Ads Testing Tool dummy phone — not a valid Israeli number
      fullName: "Test Lead",
      rawAnswers: {},
    });

    const leadConfirmation = sends.find((p) => p.template.name === "lead_confirmation");
    const interestQuestion = sends.find((p) => p.template.name === "project_interest_question");
    const newLeadNotification = sends.find((p) => p.template.name === "new_lead_notification");

    assert.equal(leadConfirmation.to, "972543596761");
    assert.equal(interestQuestion.to, "972543596761");
    // The admin notification still reports the raw dummy phone in its body text.
    assert.equal(newLeadNotification.to, "972543596761");
    assert.equal(
      newLeadNotification.template.components[0].parameters[1].text,
      "1234567890",
    );
  } finally {
    axios.post = original;
  }
});

test("runLeadAutomation sends directly to a real lead phone (no fallback)", async () => {
  process.env.META_WHATSAPP_PHONE_NUMBER_ID = "1165486109988466";
  process.env.META_WHATSAPP_ACCESS_TOKEN = "test-token";
  process.env.META_GRAPH_API_VERSION = "v25.0";
  process.env.WHATSAPP_ADMIN_PHONE = "972543596761";

  const controller = require("../src/controllers/facebookWebhook.controller");

  const original = axios.post;
  const sends = [];
  axios.post = async (_url, payload) => {
    sends.push(payload);
    return {
      data: { messages: [{ id: "wamid.out" }], contacts: [{ wa_id: payload.to }] },
    };
  };

  try {
    await controller.runLeadAutomation({
      phone: "0525555555",
      fullName: "Helal Ali",
      rawAnswers: {},
    });

    const leadConfirmation = sends.find((p) => p.template.name === "lead_confirmation");
    assert.equal(leadConfirmation.to, "972525555555");
  } finally {
    axios.post = original;
  }
});

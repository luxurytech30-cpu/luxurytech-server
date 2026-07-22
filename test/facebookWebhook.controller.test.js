const test = require("node:test");
const assert = require("node:assert/strict");
const axios = require("axios");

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

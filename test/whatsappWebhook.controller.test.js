const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs/promises");
const os = require("node:os");
const crypto = require("node:crypto");
const axios = require("axios");

function sign(body, secret) {
  const hex = crypto.createHmac("sha256", secret).update(body).digest("hex");
  return `sha256=${hex}`;
}

async function tempFilePath(prefix) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  return path.join(dir, "data.json");
}

function buildMessagePayload(messageId, from, text) {
  return {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "waba-1",
        changes: [
          {
            field: "messages",
            value: {
              messages: [{ id: messageId, from, type: "text", text: { body: text } }],
            },
          },
        ],
      },
    ],
  };
}

test("WhatsApp inbound webhook", async (t) => {
  process.env.LEADS_FILE = await tempFilePath("lt-leads-");
  process.env.FORWARDED_MESSAGES_FILE = await tempFilePath("lt-forwarded-");
  process.env.META_WHATSAPP_PHONE_NUMBER_ID = "1165486109988466";
  process.env.META_WHATSAPP_ACCESS_TOKEN = "test-token";
  process.env.META_GRAPH_API_VERSION = "v25.0";
  process.env.WHATSAPP_ADMIN_PHONE = "972541111111";

  const Lead = require("../src/models/Lead");
  const controller = require("../src/controllers/whatsappWebhook.controller");

  const lead = await Lead.create({
    leadgenId: "lead-1",
    fullName: "Helal Ali",
    phone: "0543596761",
  });

  await t.test("maps a qualification reply (1-4) and notifies the admin", async () => {
    const original = axios.post;
    const calls = [];
    axios.post = async (_url, payload) => {
      calls.push(payload);
      return {
        data: { messages: [{ id: "wamid.out.1" }], contacts: [{ wa_id: "972541111111" }] },
      };
    };
    try {
      await controller.processPayload(buildMessagePayload("wamid.in.1", "972543596761", "1"));

      assert.equal(calls.length, 1);
      assert.equal(calls[0].template.name, "new_qualification_response");
      const texts = calls[0].template.components[0].parameters.map((p) => p.text);
      assert.deepEqual(texts, [
        "Helal Ali",
        "0543596761",
        "אני יודע מה אני צריך ומוכן להשקיע, מחפש מישהו מקצועי",
      ]);

      const updated = await Lead.findById(lead._id);
      assert.equal(updated.qualificationAnswerRaw, "1");
      assert.equal(
        updated.qualificationAnswer,
        "אני יודע מה אני צריך ומוכן להשקיע, מחפש מישהו מקצועי",
      );
      assert.equal(updated.status, "answered");
    } finally {
      axios.post = original;
    }
  });

  await t.test("maps all four qualification options correctly", async () => {
    const original = axios.post;
    const answersSent = [];
    axios.post = async (_url, payload) => {
      answersSent.push(payload.template.components[0].parameters[2].text);
      return { data: { messages: [{ id: "wamid.out" }], contacts: [{ wa_id: "972541111111" }] } };
    };
    try {
      await controller.processPayload(buildMessagePayload("wamid.q2", "972543596761", "2"));
      await controller.processPayload(buildMessagePayload("wamid.q3", "972543596761", "3"));
      await controller.processPayload(buildMessagePayload("wamid.q4", "972543596761", "4"));

      assert.deepEqual(answersSent, [
        "מחפש פתרון זול וכמה שפחות השקעה",
        "רוצה להבין קודם מה מתאים לעסק שלי",
        "רק בודק הצעה כרגע",
      ]);
    } finally {
      axios.post = original;
    }
  });

  await t.test("ignores duplicate inbound message IDs", async () => {
    const original = axios.post;
    let callCount = 0;
    axios.post = async () => {
      callCount += 1;
      return { data: { messages: [{ id: "wamid.out" }], contacts: [{ wa_id: "972541111111" }] } };
    };
    try {
      await controller.processPayload(buildMessagePayload("wamid.dup", "972543596761", "1"));
      await controller.processPayload(buildMessagePayload("wamid.dup", "972543596761", "1"));
      assert.equal(callCount, 1);
    } finally {
      axios.post = original;
    }
  });

  await t.test("forwards a '1'-'4' reply from an unrecognized number to the admin as a plain message (not the qualification template)", async () => {
    const original = axios.post;
    let captured = null;
    axios.post = async (_url, payload) => {
      captured = payload;
      return { data: {} };
    };
    try {
      await controller.processPayload(buildMessagePayload("wamid.unknown", "972500000000", "1"));
      assert.equal(captured.type, "text");
      assert.equal(captured.to, "972541111111");
      assert.match(captured.text.body, /972500000000/);
    } finally {
      axios.post = original;
    }
  });

  await t.test("forwards free-text replies outside the 1-4 range to the admin", async () => {
    const original = axios.post;
    let captured = null;
    axios.post = async (_url, payload) => {
      captured = payload;
      return { data: {} };
    };
    try {
      await controller.processPayload(buildMessagePayload("wamid.freetext", "972543596761", "hello"));
      assert.equal(captured.type, "text");
      assert.equal(captured.to, "972541111111");
      assert.match(captured.text.body, /Helal Ali/);
      assert.match(captured.text.body, /hello/);
    } finally {
      axios.post = original;
    }
  });

  await t.test("a closed admin session (send failure) is logged, not thrown", async () => {
    const original = axios.post;
    axios.post = async () => {
      const error = new Error("Request failed with status code 470");
      error.response = {
        status: 470,
        data: { error: { message: "Message failed to send because more than 24 hours have passed", code: 470 } },
      };
      throw error;
    };
    try {
      await assert.doesNotReject(() =>
        controller.processPayload(buildMessagePayload("wamid.closed-session", "972543596761", "hey")),
      );
    } finally {
      axios.post = original;
    }
  });

  await t.test("ignores status/delivery-receipt changes", async () => {
    const original = axios.post;
    let callCount = 0;
    axios.post = async () => {
      callCount += 1;
      return { data: {} };
    };
    try {
      await controller.processPayload({
        object: "whatsapp_business_account",
        entry: [
          {
            id: "waba-1",
            changes: [
              {
                field: "messages",
                value: { statuses: [{ id: "wamid.status", status: "delivered" }] },
              },
            ],
          },
        ],
      });
      assert.equal(callCount, 0);
    } finally {
      axios.post = original;
    }
  });

  await t.test("verifyWebhook echoes hub.challenge when the verify token matches", () => {
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = "my-verify-token";
    const req = {
      query: {
        "hub.mode": "subscribe",
        "hub.verify_token": "my-verify-token",
        "hub.challenge": "12345",
      },
    };
    let statusCode;
    let sentBody;
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      send(body) {
        sentBody = body;
        return this;
      },
      sendStatus(code) {
        statusCode = code;
        return this;
      },
    };
    controller.verifyWebhook(req, res);
    assert.equal(statusCode, 200);
    assert.equal(sentBody, "12345");
  });

  await t.test("verifyWebhook rejects a mismatched verify token", () => {
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = "my-verify-token";
    const req = {
      query: {
        "hub.mode": "subscribe",
        "hub.verify_token": "wrong-token",
        "hub.challenge": "12345",
      },
    };
    let statusCode;
    const res = { sendStatus(code) { statusCode = code; return this; } };
    controller.verifyWebhook(req, res);
    assert.equal(statusCode, 403);
  });

  await t.test("receiveTestWebhook rejects requests without the correct bearer token", () => {
    process.env.DEV_TEST_WEBHOOK_TOKEN = "dev-secret";
    const req = { get: () => "Bearer wrong-token", body: {} };
    let statusCode;
    const res = { sendStatus(code) { statusCode = code; return this; } };
    controller.receiveTestWebhook(req, res);
    assert.equal(statusCode, 403);
  });

  await t.test("receiveTestWebhook rejects requests when DEV_TEST_WEBHOOK_TOKEN is unset", () => {
    delete process.env.DEV_TEST_WEBHOOK_TOKEN;
    const req = { get: () => "Bearer anything", body: {} };
    let statusCode;
    const res = { sendStatus(code) { statusCode = code; return this; } };
    controller.receiveTestWebhook(req, res);
    assert.equal(statusCode, 403);
  });

  await t.test("receiveTestWebhook accepts a matching bearer token and processes the payload", async () => {
    process.env.DEV_TEST_WEBHOOK_TOKEN = "dev-secret";
    const original = axios.post;
    let called = false;
    axios.post = async () => {
      called = true;
      return { data: { messages: [{ id: "wamid.out" }], contacts: [{ wa_id: "972541111111" }] } };
    };
    try {
      const req = {
        get: () => "Bearer dev-secret",
        body: buildMessagePayload("wamid.dev-test", "972543596761", "3"),
      };
      let statusCode;
      const res = { sendStatus(code) { statusCode = code; return this; } };
      controller.receiveTestWebhook(req, res);
      assert.equal(statusCode, 200);

      // processing happens via setImmediate, after several awaited file-I/O
      // steps (dedup claim, lead lookup) — give it a short beat to finish.
      await new Promise((resolve) => setTimeout(resolve, 50));
      assert.equal(called, true);
    } finally {
      axios.post = original;
      delete process.env.DEV_TEST_WEBHOOK_TOKEN;
    }
  });

  await t.test("receiveWebhook accepts a signature computed with META_WHATSAPP_APP_SECRET", () => {
    process.env.META_WHATSAPP_APP_SECRET = "whatsapp-app-secret";
    const payload = buildMessagePayload("wamid.sig-ok", "972543596761", "hello");
    const rawBody = JSON.stringify(payload);
    const req = {
      rawBody,
      body: payload,
      get: (header) =>
        header === "x-hub-signature-256" ? sign(rawBody, "whatsapp-app-secret") : undefined,
    };
    let statusCode;
    const res = { sendStatus(code) { statusCode = code; return this; } };
    controller.receiveWebhook(req, res);
    assert.equal(statusCode, 200);
    delete process.env.META_WHATSAPP_APP_SECRET;
  });

  await t.test("receiveWebhook rejects a signature computed with META_APP_SECRET (the Lead Ads app's secret, not WhatsApp's)", () => {
    process.env.META_APP_SECRET = "lead-ads-secret";
    process.env.META_WHATSAPP_APP_SECRET = "whatsapp-app-secret";
    const payload = buildMessagePayload("wamid.sig-wrong-app", "972543596761", "hello");
    const rawBody = JSON.stringify(payload);
    const req = {
      rawBody,
      body: payload,
      // Signed with the Lead Ads app's secret — must not validate against WhatsApp's.
      get: (header) =>
        header === "x-hub-signature-256" ? sign(rawBody, "lead-ads-secret") : undefined,
    };
    let statusCode;
    const res = { sendStatus(code) { statusCode = code; return this; } };
    controller.receiveWebhook(req, res);
    assert.equal(statusCode, 403);
    delete process.env.META_APP_SECRET;
    delete process.env.META_WHATSAPP_APP_SECRET;
  });
});

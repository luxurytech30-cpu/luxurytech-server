const test = require("node:test");
const assert = require("node:assert/strict");
const axios = require("axios");

const BASE_ENV = {
  META_GRAPH_API_VERSION: "v25.0",
  META_WHATSAPP_PHONE_NUMBER_ID: "1165486109988466",
  META_WHATSAPP_WABA_ID: "1562664338973606",
  META_WHATSAPP_ACCESS_TOKEN: "test-token",
  WHATSAPP_ADMIN_PHONE: "972541111111",
};

async function withEnv(vars, fn) {
  const original = {};
  for (const key of Object.keys(vars)) {
    original[key] = process.env[key];
    if (vars[key] === undefined) delete process.env[key];
    else process.env[key] = vars[key];
  }
  try {
    return await fn();
  } finally {
    for (const key of Object.keys(original)) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
  }
}

async function withMockedPost(mock, fn) {
  const original = axios.post;
  axios.post = mock;
  try {
    return await fn();
  } finally {
    axios.post = original;
  }
}

test("normalizeIsraeliPhone", async (t) => {
  const { normalizeIsraeliPhone } = require("../src/services/whatsapp.service");

  await t.test("converts a local 05... number to 972 international format", () => {
    assert.equal(normalizeIsraeliPhone("0541234567"), "972541234567");
  });

  await t.test("strips +, spaces and hyphens", () => {
    assert.equal(normalizeIsraeliPhone("+972 54-123-4567"), "972541234567");
  });

  await t.test("accepts an already-international number", () => {
    assert.equal(normalizeIsraeliPhone("972541234567"), "972541234567");
  });

  await t.test("rejects numbers that are too short", () => {
    assert.equal(normalizeIsraeliPhone("123"), null);
  });

  await t.test("rejects empty/undefined/null input", () => {
    assert.equal(normalizeIsraeliPhone(undefined), null);
    assert.equal(normalizeIsraeliPhone(null), null);
    assert.equal(normalizeIsraeliPhone(""), null);
  });
});

test("sendTemplateMessage throws a descriptive error when required env vars are missing", async () => {
  await withEnv(
    { META_WHATSAPP_PHONE_NUMBER_ID: undefined, META_WHATSAPP_ACCESS_TOKEN: undefined },
    async () => {
      const { sendTemplateMessage } = require("../src/services/whatsapp.service");
      await assert.rejects(
        () => sendTemplateMessage({ to: "972541234567", templateName: "lead_confirmation" }),
        /META_WHATSAPP_PHONE_NUMBER_ID/,
      );
    },
  );
});

test("sendTemplateMessage rejects an invalid destination phone number", async () => {
  await withEnv(BASE_ENV, async () => {
    const { sendTemplateMessage } = require("../src/services/whatsapp.service");
    await assert.rejects(
      () => sendTemplateMessage({ to: "123", templateName: "lead_confirmation" }),
      /Invalid destination phone number/,
    );
  });
});

test("sendLeadConfirmation sends the body parameter in the documented order", async () => {
  await withEnv(BASE_ENV, async () => {
    let captured = null;
    await withMockedPost(
      async (url, payload) => {
        captured = { url, payload };
        return {
          data: { messages: [{ id: "wamid.1" }], contacts: [{ wa_id: "972525555555" }] },
        };
      },
      async () => {
        const { sendLeadConfirmation } = require("../src/services/whatsapp.service");
        const result = await sendLeadConfirmation({ to: "0525555555", fullName: "Helal Ali" });

        assert.match(captured.url, /\/1165486109988466\/messages$/);
        assert.equal(captured.payload.to, "972525555555");
        assert.equal(captured.payload.template.name, "lead_confirmation");
        assert.equal(captured.payload.template.language.code, "he");
        assert.deepEqual(captured.payload.template.components, [
          { type: "body", parameters: [{ type: "text", text: "Helal Ali" }] },
        ]);
        assert.equal(result.messageId, "wamid.1");
        assert.equal(result.waId, "972525555555");
      },
    );
  });
});

test("sendProjectInterestQuestion omits the body component (template has no variables)", async () => {
  await withEnv(BASE_ENV, async () => {
    let captured = null;
    await withMockedPost(
      async (_url, payload) => {
        captured = payload;
        return {
          data: { messages: [{ id: "wamid.2" }], contacts: [{ wa_id: "972525555555" }] },
        };
      },
      async () => {
        const { sendProjectInterestQuestion } = require("../src/services/whatsapp.service");
        await sendProjectInterestQuestion({ to: "972525555555" });
        assert.equal(captured.template.components, undefined);
      },
    );
  });
});

test("sendNewLeadNotification sends all 7 body parameters in the documented order", async () => {
  await withEnv(BASE_ENV, async () => {
    let captured = null;
    await withMockedPost(
      async (_url, payload) => {
        captured = payload;
        return {
          data: { messages: [{ id: "wamid.3" }], contacts: [{ wa_id: "972541111111" }] },
        };
      },
      async () => {
        const { sendNewLeadNotification } = require("../src/services/whatsapp.service");
        await sendNewLeadNotification({
          fullName: "Helal Ali",
          phone: "0543596761",
          email: "helal@example.com",
          campaignName: "Custom Management System Campaign",
          adName: "CRM Video Ad 1",
          formName: "Management System Lead Form",
          answers: "תקציב: 15,000 ₪ | מוכן להתחיל: כן",
        });
        const texts = captured.template.components[0].parameters.map((p) => p.text);
        assert.deepEqual(texts, [
          "Helal Ali",
          "0543596761",
          "helal@example.com",
          "Custom Management System Campaign",
          "CRM Video Ad 1",
          "Management System Lead Form",
          "תקציב: 15,000 ₪ | מוכן להתחיל: כן",
        ]);
      },
    );
  });
});

test("sendNewLeadNotification fills missing values with the Hebrew fallback text", async () => {
  await withEnv(BASE_ENV, async () => {
    let captured = null;
    await withMockedPost(
      async (_url, payload) => {
        captured = payload;
        return {
          data: { messages: [{ id: "wamid.4" }], contacts: [{ wa_id: "972541111111" }] },
        };
      },
      async () => {
        const { sendNewLeadNotification } = require("../src/services/whatsapp.service");
        await sendNewLeadNotification({ fullName: "Helal Ali", phone: "0543596761" });
        const texts = captured.template.components[0].parameters.map((p) => p.text);
        assert.equal(texts[2], "לא זמין"); // email
        assert.equal(texts[6], "לא זמין"); // answers
      },
    );
  });
});

test("sendLeadVideoMessage attaches a video header via a public link", async () => {
  await withEnv(BASE_ENV, async () => {
    let captured = null;
    await withMockedPost(
      async (_url, payload) => {
        captured = payload;
        return {
          data: { messages: [{ id: "wamid.5" }], contacts: [{ wa_id: "972525555555" }] },
        };
      },
      async () => {
        const { sendLeadVideoMessage } = require("../src/services/whatsapp.service");
        await sendLeadVideoMessage({
          to: "972525555555",
          videoUrl: "https://example.com/videos/demo.mp4",
        });
        assert.deepEqual(captured.template.components, [
          {
            type: "header",
            parameters: [{ type: "video", video: { link: "https://example.com/videos/demo.mp4" } }],
          },
        ]);
      },
    );
  });
});

test("sendLeadVideoMessage attaches a video header via a Meta media ID", async () => {
  await withEnv(BASE_ENV, async () => {
    let captured = null;
    await withMockedPost(
      async (_url, payload) => {
        captured = payload;
        return {
          data: { messages: [{ id: "wamid.6" }], contacts: [{ wa_id: "972525555555" }] },
        };
      },
      async () => {
        const { sendLeadVideoMessage } = require("../src/services/whatsapp.service");
        await sendLeadVideoMessage({ to: "972525555555", videoId: "1234567890" });
        assert.deepEqual(captured.template.components, [
          { type: "header", parameters: [{ type: "video", video: { id: "1234567890" } }] },
        ]);
      },
    );
  });
});

test("sendLeadVideoMessage requires either a video URL or a media ID", async () => {
  await withEnv(BASE_ENV, async () => {
    const { sendLeadVideoMessage } = require("../src/services/whatsapp.service");
    await assert.rejects(
      () => sendLeadVideoMessage({ to: "972525555555" }),
      /videoUrl or videoId/,
    );
  });
});

test("Meta API errors are wrapped with code, subcode, message and fbtrace_id", async () => {
  await withEnv(BASE_ENV, async () => {
    await withMockedPost(
      async () => {
        const error = new Error("Request failed with status code 400");
        error.response = {
          status: 400,
          data: {
            error: {
              message: "(#132000) Number of parameters does not match the expected number of params",
              type: "OAuthException",
              code: 132000,
              error_subcode: 2494010,
              error_user_title: "Parameter Mismatch",
              error_user_msg: "מספר הפרמטרים אינו תואם לתבנית",
              fbtrace_id: "AbCdEfGh12345",
            },
          },
        };
        throw error;
      },
      async () => {
        const { sendLeadConfirmation } = require("../src/services/whatsapp.service");
        await assert.rejects(
          () => sendLeadConfirmation({ to: "972525555555", fullName: "Helal Ali" }),
          (error) => {
            assert.equal(error.code, 132000);
            assert.equal(error.errorSubcode, 2494010);
            assert.equal(error.errorUserTitle, "Parameter Mismatch");
            assert.equal(error.errorUserMsg, "מספר הפרמטרים אינו תואם לתבנית");
            assert.equal(error.fbtraceId, "AbCdEfGh12345");
            assert.match(error.message, /Number of parameters does not match/);
            return true;
          },
        );
      },
    );
  });
});

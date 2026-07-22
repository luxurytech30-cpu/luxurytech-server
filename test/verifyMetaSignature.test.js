const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const verifyMetaSignature = require("../src/utils/verifyMetaSignature");

function sign(body, secret) {
  const hex = crypto.createHmac("sha256", secret).update(body).digest("hex");
  return `sha256=${hex}`;
}

test("verifyMetaSignature", async (t) => {
  await t.test("accepts a signature computed with the default META_APP_SECRET", () => {
    process.env.META_APP_SECRET = "lead-ads-secret";
    const body = JSON.stringify({ hello: "world" });
    assert.equal(verifyMetaSignature(body, sign(body, "lead-ads-secret")), true);
    delete process.env.META_APP_SECRET;
  });

  await t.test("accepts a signature computed with an explicitly passed secret", () => {
    const body = JSON.stringify({ hello: "whatsapp" });
    assert.equal(
      verifyMetaSignature(body, sign(body, "whatsapp-app-secret"), "whatsapp-app-secret"),
      true,
    );
  });

  await t.test("rejects a signature computed with a different app's secret — the Lead Ads/WhatsApp mismatch bug", () => {
    const body = JSON.stringify({ hello: "whatsapp" });
    assert.equal(
      verifyMetaSignature(body, sign(body, "lead-ads-secret"), "whatsapp-app-secret"),
      false,
    );
  });

  await t.test("rejects when no secret is configured or passed", () => {
    delete process.env.META_APP_SECRET;
    const body = JSON.stringify({ hello: "world" });
    assert.equal(verifyMetaSignature(body, sign(body, "whatever")), false);
  });

  await t.test("rejects a missing signature header", () => {
    assert.equal(verifyMetaSignature("body", undefined, "secret"), false);
  });
});

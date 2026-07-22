const crypto = require("crypto");

// `secret` defaults to META_APP_SECRET (the Lead Ads / Page app), but the
// WhatsApp webhook lives on a different Meta App with its own App Secret —
// callers on that side must pass META_WHATSAPP_APP_SECRET explicitly.
module.exports = function verifyMetaSignature(
  rawBody,
  header,
  secret = process.env.META_APP_SECRET,
) {
  if (!header || !rawBody || !secret) return false;
  const [algorithm, hex] = header.split("=");
  if (algorithm !== "sha256" || !/^[a-f0-9]{64}$/i.test(hex || "")) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest();
  const received = Buffer.from(hex, "hex");
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
};

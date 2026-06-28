const crypto = require("crypto");
module.exports = function verifyMetaSignature(rawBody, header) {
  if (!header || !rawBody || !process.env.META_APP_SECRET) return false;
  const [algorithm, hex] = header.split("=");
  if (algorithm !== "sha256" || !/^[a-f0-9]{64}$/i.test(hex || "")) return false;
  const expected = crypto.createHmac("sha256", process.env.META_APP_SECRET).update(rawBody).digest();
  const received = Buffer.from(hex, "hex");
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
};

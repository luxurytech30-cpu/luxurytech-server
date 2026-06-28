const MAP = {
  full_name: "fullName",
  phone_number: "phone",
  phone: "phone",
  email: "email",
  "מה שם העסק ומה התחום?": "businessNameAndField",
  "מה_שם_העסק_ומה_התחום?": "businessNameAndField",
  "איזה פתרון מעניין אותך?": "interestedSolution",
  "איזה_פתרון_מעניין_אותך?": "interestedSolution",
  "באיזה שלב אתה נמצא כרגע?": "currentStage",
  "באיזה_שלב_אתה_נמצא_כרגע?": "currentStage",
  "מתי נוח שנחזור אליך?": "callbackTime",
  "מתי_נוח_שנחזור_אליך_בשיחה?": "callbackTime",
};
function date(value) {
  if (!value) return undefined;
  const result = new Date(typeof value === "number" ? value * 1000 : value);
  return Number.isNaN(result.getTime()) ? undefined : result;
}
module.exports = function normalizeFacebookLead(rawLead, event = {}) {
  const rawAnswers = {};
  for (const field of rawLead.field_data || []) {
    if (!field || typeof field.name !== "string") continue;
    rawAnswers[field.name] = Array.isArray(field.values) ? field.values.join(", ") : String(field.values ?? "");
  }
  const lead = {
    source: "facebook_lead_form",
    leadgenId: String(event.leadgen_id || rawLead.id || ""),
    formId: String(event.form_id || rawLead.form_id || ""),
    adId: String(event.ad_id || rawLead.ad_id || ""),
    pageId: String(event.page_id || ""),
    webhookCreatedTime: date(event.created_time),
    leadCreatedTime: date(rawLead.created_time),
    rawAnswers, rawLead, status: "new",
  };
  for (const [field, property] of Object.entries(MAP)) {
    if (rawAnswers[field] !== undefined) lead[property] = rawAnswers[field];
  }
  return lead;
};

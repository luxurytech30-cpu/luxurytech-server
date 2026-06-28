const mongoose = require("mongoose");
const STATUSES = ["new", "whatsapp_sent", "answered", "call_scheduled", "proposal_sent", "closed", "not_relevant", "follow_up"];
const schema = new mongoose.Schema({
  source: { type: String, default: "facebook_lead_form" },
  leadgenId: { type: String, required: true, unique: true, index: true },
  formId: String, adId: String, pageId: String,
  webhookCreatedTime: Date, leadCreatedTime: Date,
  fullName: String, phone: String, email: String,
  businessNameAndField: String, interestedSolution: String,
  currentStage: String, callbackTime: String,
  rawAnswers: { type: mongoose.Schema.Types.Mixed, default: {} },
  rawLead: { type: mongoose.Schema.Types.Mixed, required: true },
  status: { type: String, enum: STATUSES, default: "new" },
}, { timestamps: true });
module.exports = mongoose.model("Lead", schema);
module.exports.STATUSES = STATUSES;

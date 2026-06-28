const mongoose = require("mongoose");
const Lead = require("../models/Lead");
const { STATUSES } = require("../models/Lead");
async function listLeads(_req, res, next) {
  try { res.json(await Lead.find().sort({ createdAt: -1 })); } catch (error) { next(error); }
}
async function getLead(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: "Invalid lead id" });
    const lead = await Lead.findById(req.params.id);
    return lead ? res.json(lead) : res.status(404).json({ error: "Lead not found" });
  } catch (error) { return next(error); }
}
async function updateStatus(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: "Invalid lead id" });
    if (!STATUSES.includes(req.body?.status)) return res.status(400).json({ error: "Invalid status", allowed: STATUSES });
    const lead = await Lead.findByIdAndUpdate(req.params.id, { status: req.body.status }, { new: true, runValidators: true });
    return lead ? res.json(lead) : res.status(404).json({ error: "Lead not found" });
  } catch (error) { return next(error); }
}
module.exports = { listLeads, getLead, updateStatus };

const Lead = require("../models/Lead");
const { STATUSES } = require("../models/Lead");
async function listLeads(_req, res, next) {
  try { res.json(await Lead.findAll()); } catch (error) { next(error); }
}
async function getLead(req, res, next) {
  try {
    const lead = await Lead.findById(req.params.id);
    return lead ? res.json(lead) : res.status(404).json({ error: "Lead not found" });
  } catch (error) { return next(error); }
}
async function updateStatus(req, res, next) {
  try {
    if (!STATUSES.includes(req.body?.status)) return res.status(400).json({ error: "Invalid status", allowed: STATUSES });
    const lead = await Lead.updateStatus(req.params.id, req.body.status);
    return lead ? res.json(lead) : res.status(404).json({ error: "Lead not found" });
  } catch (error) { return next(error); }
}
module.exports = { listLeads, getLead, updateStatus };

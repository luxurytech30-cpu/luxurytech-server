const express = require("express");
const cors = require("cors");
const { getLastReport } = require("../index");
const app = express();
app.use(cors());
app.use(express.json({ verify: (req, _res, buffer) => { req.rawBody = Buffer.from(buffer); } }));
app.get("/", (_req, res) => res.send("LT Facebook Lead Webhook is running"));
app.get("/ping", (_req, res) => {
  const report = getLastReport();
  const allOk = report.allHealthy !== false;
  const problems = allOk ? [] : [
    ...report.greenInstances.filter((item) => !item.healthy).map((item) => item.name),
    ...report.websites.filter((item) => !item.healthy).map((item) => item.name),
  ];
  res.status(allOk ? 200 : 503).json({
    status: allOk ? "ok" : "degraded",
    checkedAt: report.checkedAt,
    ...(problems.length > 0 && { problems }),
  });
});
app.get("/health", (_req, res) => {
  const report = getLastReport();
  res.status(report.allHealthy === false ? 503 : 200).json(report);
});
app.use("/webhooks", require("./routes/webhook.routes"));
app.use("/api/leads", require("./routes/lead.routes"));
app.use((_req, res) => res.status(404).json({ error: "Not found" }));
app.use((error, _req, res, _next) => {
  console.error("Request error:", error.message);
  res.status(error.status || 500).json({ error: "Internal server error" });
});
module.exports = app;

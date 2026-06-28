require("dotenv").config();
const axios = require("axios");
const cron = require("node-cron");
const nodemailer = require("nodemailer");
const http = require("http");

const PORT = process.env.PORT || 3000;

const GREEN_API_BASE = "https://api.green-api.com";
const CHECK_INTERVAL = process.env.CHECK_INTERVAL_MINUTES || 5;
const MONITOR_ENABLED = process.env.MONITOR_ENABLED?.toLowerCase() === "true";
const WEBSITE_CHECKS_ENABLED =
  process.env.WEBSITE_CHECKS_ENABLED?.toLowerCase() === "true";
const ALERT_COOLDOWN_MS = 30 * 60 * 1000; // 30 min between repeat alerts for same issue

const GREEN_INSTANCES = [
  {
    name: "Web Orders",
    instanceId: process.env.GREEN_API_INSTANCE_ID,
    token: process.env.GREEN_API_TOKEN,
  },
];

const ALERT_PHONES = ["972543596761", "972528938327"];

const WEBSITES = [
  {
    name: "Amany Project Backend",
    url: "https://amanyprojectback.onrender.com",
  },
  { name: "Meiza Backend", url: "https://meiza-back-ilb5.onrender.com/health" },
  {
    name: "Nahawand Backend",
    url: "https://nahawand-back.onrender.com/api/health",
  },
  { name: "Nour Backend", url: "https://nour-back.onrender.com/health" },
  { name: "Wrap Backend", url: "https://wrap-back.onrender.com/api/test" },
  { name: "Meiza Website", url: "https://www.meiza.online/" },
  { name: "Amanda Line", url: "https://amanda-line.vercel.app/" },
  { name: "Apex Website", url: "https://apex-nine-mu.vercel.app/" },
  { name: "Skin Glow", url: "https://skinglow.beauty/" },
  { name: "Perfect Wrap", url: "https://www.perfectwrap2021.com/" },
  { name: "Lord Brands", url: "https://lord-brands.com/" },
];

// Cooldown tracker — prevents repeat-spamming for the same ongoing issue
const lastAlertTimes = new Map();

// Latest results — served by the /health endpoint
let lastReport = {
  checkedAt: null,
  greenInstances: [],
  websites: [],
  allHealthy: null,
};

// ─── Checks ────────────────────────────────────────────────────────────────

async function checkGreenInstance(instance) {
  try {
    const res = await axios.get(
      `${GREEN_API_BASE}/waInstance${instance.instanceId}/getStateInstance/${instance.token}`,
      { timeout: 15000 },
    );
    const state = res.data?.stateInstance;
    return {
      name: instance.name,
      instanceId: instance.instanceId,
      healthy: state === "authorized",
      state: state || "unknown",
      error: null,
    };
  } catch (err) {
    return {
      name: instance.name,
      instanceId: instance.instanceId,
      healthy: false,
      state: "unreachable",
      error: err.message,
    };
  }
}

async function checkWebsite(site) {
  try {
    const res = await axios.get(site.url, {
      timeout: 15000,
      // treat 4xx as "alive but wrong", only 5xx / network errors = down
      validateStatus: (s) => s < 500,
    });
    const healthy = res.status >= 200 && res.status < 400;
    return {
      name: site.name,
      url: site.url,
      healthy,
      status: res.status,
      error: null,
    };
  } catch (err) {
    return {
      name: site.name,
      url: site.url,
      healthy: false,
      status: err.response?.status || null,
      error: err.code === "ECONNABORTED" ? "Timeout" : err.message,
    };
  }
}

// ─── Alerts ────────────────────────────────────────────────────────────────

function needsAlert(key) {
  const last = lastAlertTimes.get(key);
  return !last || Date.now() - last > ALERT_COOLDOWN_MS;
}

async function sendWhatsApp(text, senderInstance) {
  for (const phone of ALERT_PHONES) {
    try {
      await axios.post(
        `${GREEN_API_BASE}/waInstance${senderInstance.instanceId}/sendMessage/${senderInstance.token}`,
        { chatId: `${phone}@c.us`, message: text },
        { timeout: 15000 },
      );
      console.log(`    WhatsApp sent to ${phone}`);
    } catch (err) {
      console.error(`    WhatsApp failed to ${phone}: ${err.message}`);
    }
  }
}

const ALERT_EMAILS = [
  "helalali358@gmail.com",
  "luxurytech30@gmail.com",
  "bader.boshnak.111111@gmail.com",
];

async function sendEmail(subject, text) {
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    console.warn(
      "    Email not configured — set EMAIL_USER and EMAIL_PASS in .env",
    );
    return;
  }
  const transporter = nodemailer.createTransport({
    service: process.env.EMAIL_SERVICE || "gmail",
    auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
  });
  try {
    await transporter.sendMail({
      from: process.env.EMAIL_USER,
      to: ALERT_EMAILS.join(", "),
      subject,
      text,
      html: `<pre style="font-family:monospace;font-size:14px">${text}</pre>`,
    });
    console.log(`    Email sent to: ${ALERT_EMAILS.join(", ")}`);
  } catch (err) {
    console.error(`    Email failed: ${err.message}`);
  }
}

// ─── Main check loop ────────────────────────────────────────────────────────

async function runChecks() {
  const timestamp = new Date().toLocaleString("he-IL", {
    timeZone: "Asia/Jerusalem",
  });
  console.log(`\n[${timestamp}] Running health checks...`);

  const [instanceResults, websiteResults] = await Promise.all([
    Promise.all(GREEN_INSTANCES.map(checkGreenInstance)),
    WEBSITE_CHECKS_ENABLED
      ? Promise.all(WEBSITES.map(checkWebsite))
      : Promise.resolve([]),
  ]);

  // Log results
  instanceResults.forEach((r) =>
    console.log(
      `  [Green API] ${r.name}: ${r.healthy ? "OK" : "PROBLEM"} (${r.state})`,
    ),
  );
  websiteResults.forEach((r) =>
    console.log(
      `  [Website  ] ${r.name}: ${r.healthy ? "OK" : "DOWN"} (${r.status ?? r.error})`,
    ),
  );

  // Update snapshot for /health endpoint
  lastReport = {
    checkedAt: new Date().toISOString(),
    allHealthy:
      instanceResults.every((r) => r.healthy) &&
      websiteResults.every((r) => r.healthy),
    greenInstances: instanceResults,
    websites: websiteResults,
  };

  // Collect new problems (not in cooldown)
  const newProblems = [];

  instanceResults.forEach((r) => {
    if (!r.healthy) {
      const key = `greenapi_${r.instanceId}`;
      if (needsAlert(key)) {
        newProblems.push({
          key,
          line: `Green API DOWN: ${r.name} (ID: ${r.instanceId}) — state: ${r.state}${r.error ? ", error: " + r.error : ""}`,
        });
      }
    }
  });

  websiteResults.forEach((r) => {
    if (!r.healthy) {
      const key = `website_${r.url}`;
      if (needsAlert(key)) {
        newProblems.push({
          key,
          line: `Website DOWN: ${r.name}\n  URL: ${r.url}\n  Status: ${r.status ?? "N/A"} — ${r.error || "no response"}`,
        });
      }
    }
  });

  if (newProblems.length === 0) {
    const ongoingCount =
      instanceResults.filter((r) => !r.healthy).length +
      websiteResults.filter((r) => !r.healthy).length;
    if (ongoingCount > 0) {
      console.log(
        `  ${ongoingCount} ongoing problem(s) — in cooldown, skipping repeat alert.`,
      );
    } else {
      console.log("  All systems OK.");
    }
    return;
  }

  // Build alert message
  const alertText = [
    `SYSTEM ALERT — ${timestamp}`,
    ``,
    `${newProblems.length} new problem(s) detected:`,
    ``,
    ...newProblems.map((p, i) => `${i + 1}. ${p.line}`),
  ].join("\n");

  console.log(`\n  Sending alerts for ${newProblems.length} new problem(s)...`);

  // Pick a healthy Green API instance as the WhatsApp sender
  const healthyResult = instanceResults.find((r) => r.healthy);
  const senderInstance = healthyResult
    ? GREEN_INSTANCES.find((i) => i.instanceId === healthyResult.instanceId)
    : null;

  if (senderInstance) {
    await sendWhatsApp(alertText, senderInstance);
  } else {
    console.warn(
      "  No healthy Green API instance — cannot send WhatsApp alerts.",
    );
  }

  await sendEmail("System Alert — Problems Detected", alertText);

  // Mark all as alerted so cooldown starts
  newProblems.forEach((p) => lastAlertTimes.set(p.key, Date.now()));
}

// ─── Health endpoint ─────────────────────────────────────────────────────────

if (require.main === module) http
  .createServer((req, res) => {
    const url = req.url.split("?")[0];

    // Simple ping for UptimeRobot — 200 = all OK, 503 = something is down
    if (url === "/" || url === "/ping") {
      const allOk = lastReport.allHealthy !== false;
      const problems =
        lastReport.allHealthy === false
          ? [
              ...lastReport.greenInstances
                .filter((r) => !r.healthy)
                .map((r) => r.name),
              ...lastReport.websites
                .filter((r) => !r.healthy)
                .map((r) => r.name),
            ]
          : [];
      const statusCode = allOk ? 200 : 503;
      res.writeHead(statusCode, { "Content-Type": "application/json" });
      return res.end(
        JSON.stringify({
          status: allOk ? "ok" : "degraded",
          checkedAt: lastReport.checkedAt,
          ...(problems.length > 0 && { problems }),
        }),
      );
    }

    // Full report for manual inspection
    if (url === "/health") {
      const statusCode = lastReport.allHealthy === false ? 503 : 200;
      res.writeHead(statusCode, { "Content-Type": "application/json" });
      return res.end(JSON.stringify(lastReport, null, 2));
    }

    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not found" }));
  })
  .listen(PORT, "0.0.0.0", () => {
    console.log(`Health endpoint listening on port ${PORT}`);
  });

// ─── Start ──────────────────────────────────────────────────────────────────

if (MONITOR_ENABLED) {
  console.log(`LT Monitor started — checking every ${CHECK_INTERVAL} minute(s).`);
  runChecks();
  cron.schedule(`*/${CHECK_INTERVAL} * * * *`, runChecks);
} else {
  console.log("LT Monitor paused");
}

module.exports.getLastReport = () => lastReport;

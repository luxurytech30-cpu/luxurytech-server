const { randomUUID } = require("crypto");
const fs = require("fs/promises");
const path = require("path");

const STATUSES = [
  "new", "whatsapp_sent", "answered", "call_scheduled",
  "proposal_sent", "closed", "not_relevant", "follow_up",
];

const filePath = path.resolve(
  process.env.LEADS_FILE || path.join(__dirname, "../../data/leads.json"),
);
let writeQueue = Promise.resolve();

async function readAll() {
  try {
    const contents = await fs.readFile(filePath, "utf8");
    const leads = JSON.parse(contents);
    return Array.isArray(leads) ? leads : [];
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

async function writeAll(leads) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.tmp`;
  await fs.writeFile(temporaryPath, JSON.stringify(leads, null, 2), "utf8");
  await fs.rename(temporaryPath, filePath);
}

function mutate(operation) {
  const result = writeQueue.then(operation);
  writeQueue = result.catch(() => {});
  return result;
}

async function create(data) {
  return mutate(async () => {
    const leads = await readAll();
    if (leads.some((lead) => lead.leadgenId === data.leadgenId)) {
      const error = new Error("Duplicate leadgenId");
      error.code = 11000;
      throw error;
    }

    const now = new Date().toISOString();
    const lead = {
      ...data,
      _id: randomUUID(),
      status: data.status || "new",
      createdAt: now,
      updatedAt: now,
    };
    leads.push(lead);
    await writeAll(leads);
    return lead;
  });
}

async function findAll() {
  const leads = await readAll();
  return leads.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

async function findById(id) {
  return (await readAll()).find((lead) => lead._id === id) || null;
}

async function updateStatus(id, status) {
  return mutate(async () => {
    const leads = await readAll();
    const lead = leads.find((item) => item._id === id);
    if (!lead) return null;
    lead.status = status;
    lead.updatedAt = new Date().toISOString();
    await writeAll(leads);
    return lead;
  });
}

async function updateQualificationAnswer(id, { raw, mapped }) {
  return mutate(async () => {
    const leads = await readAll();
    const lead = leads.find((item) => item._id === id);
    if (!lead) return null;
    lead.qualificationAnswerRaw = raw;
    lead.qualificationAnswer = mapped;
    lead.status = "answered";
    lead.updatedAt = new Date().toISOString();
    await writeAll(leads);
    return lead;
  });
}

module.exports = {
  create,
  findAll,
  findById,
  updateStatus,
  updateQualificationAnswer,
  STATUSES,
  filePath,
};

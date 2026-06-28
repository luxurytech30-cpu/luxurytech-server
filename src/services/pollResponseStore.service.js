const fs = require("fs/promises");
const path = require("path");

const filePath = path.resolve(
  process.env.POLL_RESPONSES_FILE ||
    path.join(__dirname, "../../data/poll-responses.json"),
);
const PENDING_TIMEOUT_MS = 5 * 60 * 1000;
let writeQueue = Promise.resolve();

async function readAll() {
  try {
    const data = JSON.parse(await fs.readFile(filePath, "utf8"));
    return data && typeof data === "object" ? data : {};
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
}

async function writeAll(responses) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.tmp`;
  await fs.writeFile(
    temporaryPath,
    JSON.stringify(responses, null, 2),
    "utf8",
  );
  await fs.rename(temporaryPath, filePath);
}

function mutate(operation) {
  const result = writeQueue.then(operation);
  writeQueue = result.catch(() => {});
  return result;
}

function responseKey(payload) {
  const chatId = payload.senderData?.chatId;
  const poll = payload.messageData?.pollMessageData;
  const pollId = poll?.stanzaId || poll?.name;
  return chatId && pollId ? `${chatId}:${pollId}` : null;
}

async function claimFirstResponse(payload) {
  const key = responseKey(payload);
  if (!key) return null;

  return mutate(async () => {
    const responses = await readAll();
    const existing = responses[key];
    const pendingIsFresh =
      existing?.status === "pending" &&
      Date.now() - new Date(existing.updatedAt).getTime() < PENDING_TIMEOUT_MS;

    if (existing?.status === "sent" || pendingIsFresh) return null;

    const now = new Date().toISOString();
    responses[key] = {
      status: "pending",
      chatId: payload.senderData.chatId,
      pollId:
        payload.messageData.pollMessageData?.stanzaId ||
        payload.messageData.pollMessageData?.name,
      firstNotificationId: payload.idMessage,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    await writeAll(responses);
    return key;
  });
}

async function markResponseSent(key) {
  return mutate(async () => {
    const responses = await readAll();
    if (!responses[key]) return;
    responses[key].status = "sent";
    responses[key].updatedAt = new Date().toISOString();
    await writeAll(responses);
  });
}

async function releaseResponseClaim(key) {
  return mutate(async () => {
    const responses = await readAll();
    if (responses[key]?.status !== "pending") return;
    delete responses[key];
    await writeAll(responses);
  });
}

module.exports = {
  claimFirstResponse,
  markResponseSent,
  releaseResponseClaim,
};

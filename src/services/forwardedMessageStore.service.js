const fs = require("fs/promises");
const path = require("path");

const filePath = path.resolve(
  process.env.FORWARDED_MESSAGES_FILE ||
    path.join(__dirname, "../../data/forwarded-messages.json"),
);
let writeQueue = Promise.resolve();

async function readIds() {
  try {
    const ids = JSON.parse(await fs.readFile(filePath, "utf8"));
    return Array.isArray(ids) ? ids : [];
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

async function writeIds(ids) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.tmp`;
  await fs.writeFile(temporaryPath, JSON.stringify(ids, null, 2), "utf8");
  await fs.rename(temporaryPath, filePath);
}

function claimMessage(idMessage) {
  if (!idMessage) return Promise.resolve(false);
  const result = writeQueue.then(async () => {
    const ids = await readIds();
    if (ids.includes(idMessage)) return false;
    ids.push(idMessage);
    await writeIds(ids.slice(-2000));
    return true;
  });
  writeQueue = result.catch(() => {});
  return result;
}

async function releaseMessage(idMessage) {
  const result = writeQueue.then(async () => {
    const ids = await readIds();
    await writeIds(ids.filter((id) => id !== idMessage));
  });
  writeQueue = result.catch(() => {});
  return result;
}

module.exports = { claimMessage, releaseMessage };

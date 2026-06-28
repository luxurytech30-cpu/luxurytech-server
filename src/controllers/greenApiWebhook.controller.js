const { sendPollThankYou } = require("../services/greenApi.service");

const processedNotifications = new Set();

function receiveGreenApiWebhook(req, res) {
  const expectedToken = process.env.GREEN_API_WEBHOOK_TOKEN;
  const authorization = req.get("authorization");

  if (!expectedToken || authorization !== `Bearer ${expectedToken}`) {
    return res.sendStatus(403);
  }

  res.sendStatus(200);
  setImmediate(() => processNotification(req.body));
}

async function processNotification(payload) {
  try {
    if (
      payload?.typeWebhook !== "incomingMessageReceived" ||
      payload?.messageData?.typeMessage !== "pollUpdateMessage"
    ) {
      return;
    }

    const notificationId = payload.idMessage;
    if (notificationId && processedNotifications.has(notificationId)) return;

    const votes = payload.messageData.pollMessageData?.votes || [];
    const hasSelection = votes.some(
      (vote) =>
        Array.isArray(vote.optionVoters) && vote.optionVoters.length > 0,
    );
    if (!hasSelection) return;

    if (notificationId) {
      processedNotifications.add(notificationId);
      if (processedNotifications.size > 1000) {
        processedNotifications.delete(processedNotifications.values().next().value);
      }
    }

    await sendPollThankYou(payload.senderData?.chatId);
  } catch (error) {
    console.error(
      "Green API poll webhook failed:",
      error.response?.data || error.message,
    );
  }
}

module.exports = { receiveGreenApiWebhook, processNotification };

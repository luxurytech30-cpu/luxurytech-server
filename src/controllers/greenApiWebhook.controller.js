const Lead = require("../models/Lead");
const {
  normalizeWhatsAppPhone,
  sendPollThankYou,
  sendAdminPollAnswer,
} = require("../services/greenApi.service");
const {
  claimFirstResponse,
  markResponseSent,
  releaseResponseClaim,
} = require("../services/pollResponseStore.service");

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

    const votes = payload.messageData.pollMessageData?.votes || [];
    const hasSelection = votes.some(
      (vote) =>
        Array.isArray(vote.optionVoters) && vote.optionVoters.length > 0,
    );
    if (!hasSelection) return;

    const responseKey = await claimFirstResponse(payload);
    if (!responseKey) {
      console.log("poll thank-you already sent; duplicate ignored");
      return;
    }

    try {
      const chatId = payload.senderData?.chatId;
      const phone = normalizeWhatsAppPhone(String(chatId || "").split("@")[0]);
      const selectedAnswers = votes
        .filter((vote) => vote.optionVoters?.length > 0)
        .map((vote) => vote.optionName)
        .filter(Boolean);
      const savedLead = (await Lead.findAll()).find(
        (lead) => normalizeWhatsAppPhone(lead.phone) === phone,
      );
      const name =
        savedLead?.fullName ||
        payload.senderData?.senderName ||
        payload.senderData?.chatName;

      await sendPollThankYou(chatId);
      await sendAdminPollAnswer({
        name,
        phone,
        answers: selectedAnswers,
      });
      await markResponseSent(responseKey);
    } catch (error) {
      await releaseResponseClaim(responseKey);
      throw error;
    }
  } catch (error) {
    console.error(
      "Green API poll webhook failed:",
      error.response?.data || error.message,
    );
  }
}

module.exports = { receiveGreenApiWebhook, processNotification };

const axios = require("axios");
async function fetchLeadDetails(leadgenId) {
  console.log("fetching lead details", leadgenId);
  const version = process.env.META_GRAPH_API_VERSION || "v25.0";
  const response = await axios.get(`https://graph.facebook.com/${version}/${encodeURIComponent(leadgenId)}`, {
    params: {
      fields: "created_time,ad_id,form_id,field_data",
      access_token: process.env.META_PAGE_ACCESS_TOKEN,
    },
    timeout: 15000,
  });
  return response.data;
}

async function fetchAdDetails(adId) {
  if (!adId) return null;
  const version = process.env.META_GRAPH_API_VERSION || "v25.0";
  const response = await axios.get(
    `https://graph.facebook.com/${version}/${encodeURIComponent(adId)}`,
    {
      params: {
        fields: "name,campaign{name},adset{name}",
        access_token: process.env.META_PAGE_ACCESS_TOKEN,
      },
      timeout: 10000,
    },
  );
  return response.data;
}

module.exports = { fetchLeadDetails, fetchAdDetails };

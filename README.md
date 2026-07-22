# LT Server

Meta Lead Ads webhook backend plus the existing LT uptime monitor.

## Setup

1. Run `npm install`.
2. Copy `.env.example` to `.env` and replace all placeholders.
3. Run `npm run dev` locally or `npm start` in production.

Leads are stored in `data/leads.json`. Render's local filesystem is ephemeral,
so this file is temporary and may be reset during deployments or instance changes.

## Render and Meta setup

1. Create a Render Node Web Service.
2. Use `npm install` as the build command and `npm start` as the start command.
3. Add every `.env` variable in Render's Environment settings.
4. Set the Meta Callback URL to
   `https://YOUR_DOMAIN.com/webhooks/facebook-leads`.
5. Set Verify Token to the exact `META_VERIFY_TOKEN` value.
6. Subscribe the Page webhook to `leadgen`.
7. Add the Page access token as `META_PAGE_ACCESS_TOKEN`.
8. Test using the Meta Lead Ads Testing Tool.

## Routes

- `GET /` — service confirmation
- `GET /ping` and `GET /health` — existing monitor status
- `GET|POST /webhooks/facebook-leads` — Meta Lead Ads verification and events
- `GET|POST /webhooks/whatsapp` — WhatsApp Cloud API verification and inbound messages
- `GET /api/leads` — newest leads first
- `GET /api/leads/:id` — fetch one lead
- `PATCH /api/leads/:id/status` — update with `{ "status": "answered" }`

## WhatsApp messaging (Meta Cloud API)

All lead messaging goes through the Meta WhatsApp Cloud API — sending and
receiving. `src/services/whatsapp.service.js` exposes a generic
`sendTemplateMessage()` plus one helper per approved template. All templates
use Hebrew (`language.code: "he"`) and body parameters are sent in the exact
`{{1}}, {{2}}, ...` order documented below.

### Sent to the lead (customer)

| Template | Body params (in order) | Notes |
| --- | --- | --- |
| `lead_confirmation` | `{{1}}` full name | Sent right after the lead is saved |
| `project_interest_question` | none | Asks the lead to reply `1`-`4` |
| `lead_video_message_1` | none | VIDEO header via `video.link` or `video.id`; only sent when `LEAD_VIDEO_ENABLED=true`. Sent twice — once per video, using `LEAD_VIDEO_URL` then `LEAD_VIDEO_URL_2` — reusing the same approved template rather than needing a second one. |

### Sent to the admin (`WHATSAPP_ADMIN_PHONE`)

| Template | Body params (in order) |
| --- | --- |
| `new_lead_notification` | `{{1}}` name, `{{2}}` phone, `{{3}}` email, `{{4}}` campaign, `{{5}}` ad name, `{{6}}` form name/ID, `{{7}}` form answers |
| `new_qualification_response` | `{{1}}` name, `{{2}}` phone, `{{3}}` qualification answer |

Missing values are sent as `"לא זמין"` instead of blank/undefined.

### Automation flow

1. Meta sends a `leadgen` webhook to `/webhooks/facebook-leads` — acknowledged
   immediately (`200`), then processed in the background.
2. The lead is saved to `data/leads.json`.
3. `lead_confirmation` is sent to the lead, `new_lead_notification` to the
   admin, then `project_interest_question` to the lead. Each send is isolated
   in its own try/catch — one failure never blocks the others.
4. If `LEAD_VIDEO_ENABLED=true`, `lead_video_message_1` is also sent to the
   lead twice — once with `LEAD_VIDEO_URL`, once with `LEAD_VIDEO_URL_2` — so
   two different videos go out using the same approved template. Each send
   is isolated, so a bad link in one doesn't stop the other.
5. When the lead replies `1`, `2`, `3`, or `4` on WhatsApp, Meta posts to
   `/webhooks/whatsapp`. The reply is mapped to a Hebrew answer, saved on the
   matching lead record, and `new_qualification_response` is sent to the
   admin. Delivery/read statuses, non-text messages, replies outside `1`-`4`,
   and messages from numbers with no matching lead are all ignored. Inbound
   message IDs are deduplicated persistently in `data/forwarded-messages.json`.

### Meta / Render setup

1. In the Meta App's **WhatsApp** product settings, set the Callback URL to
   `https://YOUR_DOMAIN.com/webhooks/whatsapp` and the verify token to
   `WHATSAPP_WEBHOOK_VERIFY_TOKEN` (falls back to `META_VERIFY_TOKEN` if unset).
2. Subscribe to the `messages` webhook field.
3. Add `META_WHATSAPP_PHONE_NUMBER_ID`, `META_WHATSAPP_WABA_ID`, and
   `META_WHATSAPP_ACCESS_TOKEN` to the environment.

### Testing one template at a time

```
npm run test:whatsapp-template -- lead_confirmation
npm run test:whatsapp-template -- project_interest_question
npm run test:whatsapp-template -- lead_video_message_1     # uses LEAD_VIDEO_URL
npm run test:whatsapp-template -- lead_video_message_1 2   # uses LEAD_VIDEO_URL_2
npm run test:whatsapp-template -- new_lead_notification
npm run test:whatsapp-template -- new_qualification_response
```

The script sends `lead_confirmation`, `project_interest_question`, and
`lead_video_message_1` to `WHATSAPP_TEST_PHONE`, and the two admin templates
to `WHATSAPP_ADMIN_PHONE`. It also fetches the live template definitions from
Meta first and warns if the approved parameter count/header differs from what
this integration sends. It never runs automatically on server start.

Run `npm test` for the unit test suite (Node's built-in test runner, no extra
dependency).

### curl examples

```bash
# lead_confirmation
curl -X POST "https://graph.facebook.com/v25.0/$META_WHATSAPP_PHONE_NUMBER_ID/messages" \
  -H "Authorization: Bearer $META_WHATSAPP_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "messaging_product": "whatsapp",
    "to": "972525555555",
    "type": "template",
    "template": {
      "name": "lead_confirmation",
      "language": { "code": "he" },
      "components": [
        { "type": "body", "parameters": [{ "type": "text", "text": "Helal Ali" }] }
      ]
    }
  }'

# project_interest_question (no variables)
curl -X POST "https://graph.facebook.com/v25.0/$META_WHATSAPP_PHONE_NUMBER_ID/messages" \
  -H "Authorization: Bearer $META_WHATSAPP_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "messaging_product": "whatsapp",
    "to": "972525555555",
    "type": "template",
    "template": { "name": "project_interest_question", "language": { "code": "he" } }
  }'

# lead_video_message_1 (video header via public link)
curl -X POST "https://graph.facebook.com/v25.0/$META_WHATSAPP_PHONE_NUMBER_ID/messages" \
  -H "Authorization: Bearer $META_WHATSAPP_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "messaging_product": "whatsapp",
    "to": "972525555555",
    "type": "template",
    "template": {
      "name": "lead_video_message_1",
      "language": { "code": "he" },
      "components": [
        { "type": "header", "parameters": [{ "type": "video", "video": { "link": "https://example.com/videos/luxury-tech-demo.mp4" } }] }
      ]
    }
  }'

# new_lead_notification (to admin)
curl -X POST "https://graph.facebook.com/v25.0/$META_WHATSAPP_PHONE_NUMBER_ID/messages" \
  -H "Authorization: Bearer $META_WHATSAPP_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "messaging_product": "whatsapp",
    "to": "972541111111",
    "type": "template",
    "template": {
      "name": "new_lead_notification",
      "language": { "code": "he" },
      "components": [
        { "type": "body", "parameters": [
          { "type": "text", "text": "Helal Ali" },
          { "type": "text", "text": "0543596761" },
          { "type": "text", "text": "helal@example.com" },
          { "type": "text", "text": "Custom Management System Campaign" },
          { "type": "text", "text": "CRM Video Ad 1" },
          { "type": "text", "text": "Management System Lead Form" },
          { "type": "text", "text": "תקציב: 15,000 ₪ | מוכן להתחיל: כן" }
        ] }
      ]
    }
  }'

# new_qualification_response (to admin)
curl -X POST "https://graph.facebook.com/v25.0/$META_WHATSAPP_PHONE_NUMBER_ID/messages" \
  -H "Authorization: Bearer $META_WHATSAPP_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "messaging_product": "whatsapp",
    "to": "972541111111",
    "type": "template",
    "template": {
      "name": "new_qualification_response",
      "language": { "code": "he" },
      "components": [
        { "type": "body", "parameters": [
          { "type": "text", "text": "Helal Ali" },
          { "type": "text", "text": "0543596761" },
          { "type": "text", "text": "אני יודע מה אני צריך ומוכן להשקיע, מחפש מישהו מקצועי" }
        ] }
      ]
    }
  }'
```

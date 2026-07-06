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
- `GET|POST /webhooks/facebook-leads` — Meta verification and events
- `GET /api/leads` — newest leads first
- `GET /api/leads/:id` — fetch one lead
- `PATCH /api/leads/:id/status` — update with `{ "status": "answered" }`

Each new lead receives a WhatsApp welcome message through Green API. If the
lead has no valid phone number, the message is sent to `LEAD_FALLBACK_PHONE`.
After the welcome message, the lead receives a single-choice project poll.
Poll answers are received at `POST /webhooks/green-api` and trigger a thank-you
message. Configure Green API with this webhook URL, enable incoming-message and
poll webhooks, and use `Bearer <GREEN_API_WEBHOOK_TOKEN>` as its authorization.
Poll thank-you replies are deduplicated persistently in
`data/poll-responses.json` by chat and original poll ID.
The first answer also sends the lead's name, phone, and selected option to
`ADMIN_NOTIFICATION_PHONE`. Every new lead also sends that number the complete
form answers and available Meta ad, campaign, ad-set, form, and page details.
Regular incoming WhatsApp messages are forwarded once to the admin with sender
name, phone, message type, and readable content.

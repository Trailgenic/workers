# Summit Charms Permit Cancellation Alerts (free)

This Worker powers one product: email alerts when validated, immediately bookable
permit inventory satisfies a tracker's exact permit, selected date, and party size.

Alerts moved from Twilio text messages to email in December 2026. The reasons and every
decision behind the change are under "Email alerts" below.

## Initial verified products

- Mt. Whitney Day Use — Recreation.gov facility `445860`, division `406`
- Mt. Whitney Overnight — Recreation.gov facility `445860`, division `166`
- Half Dome Daily — Recreation.gov facility `234652`, division `31`
- King Range Wilderness (Lost Coast) — Recreation.gov facility `445864`, division `445864001`
- Mt. St. Helens Climbing Permit — Recreation.gov facility `4675309`, division `999` (added Nov 5, 2026)
- Enchantments Core Zone — Recreation.gov facility `233273`, division `30`, group quota (added Nov 5, 2026)
- Yosemite Wilderness, Happy Isles to Little Yosemite Valley (Half Dome overnight) — facility `445859`, entry point `44585917` (added Nov 5, 2026)

Checked and left out because nothing cancelled becomes bookable: Angels Landing (lottery only;
cancellations go back into the day-before lottery) and The Wave / Coyote Buttes North (lottery only).

Products without a verified bookable-inventory response are intentionally excluded.
Lottery calendars and release-deadline reminders are out of scope.

## Architecture

1. Cron identifies permit products with active, non-expired trackers.
2. The poll queue serializes product checks.
3. Product-specific adapters validate Recreation.gov responses.
4. A confirmation email (double opt-in) proves the hiker owns the address before a tracker becomes active.
5. D1 stores inventory snapshots and detects inventory increases.
6. Trackers match when `previous_remaining < party_size <= current_remaining`, or
   when their first validated observation already has sufficient inventory.
7. An idempotent notification outbox feeds the notification queue.
8. The notification consumer sends the alert email through Resend, with retries and a dead-letter queue.

Trackers with no current or future dates are automatically paused. They do not make
the health endpoint degraded: a deployed poller with no actionable trackers reports
`healthy` / `idle`. Resend's `422` (bad address or payload) cancels that one alert without
retrying; `429` and `5xx` are retried by the queue.

Lost Coast alerts include a safety reminder because Recreation.gov inventory does not
mean the coastal route is passable. Hikers must check official tides, marine forecasts,
and weather before booking.

Missing dates and malformed payloads are treated as unknown. They never overwrite the
last good snapshot or create availability alerts.

## Brand, pages and the off-season switch

Public pages (sign-up, terms, privacy, help) live on mysummitcharms.com/permit-alerts/, which
proxies `/api/permit-alerts/*` to this Worker. The Worker's own `/`, `/terms`, `/privacy` and
`/help` redirect there. Internal names (Worker, D1, queues, alerts.trailgenic.com) are unchanged
so the existing database and queues keep working; no visitor sees them.

- `SIGNUPS_OPEN` — `"false"` closes `POST /trackers` with a 503 "open again in spring". Set to `"true"` to launch.
- `CHARM_FOLLOWUP_ENABLED` — `"false"` by default. When `"true"`, hikers who ticked the separate
  optional box get one email 2 to 14 days after their last permit date (sent 17:00 UTC) offering a charm.
  It is a marketing email, so set `CHARM_FOLLOWUP_POSTAL_ADDRESS` (a mailing address, required by
  US CAN-SPAM) before switching it on.
- `ALERT_FROM_EMAIL` — the sender, `Summit Charms Permit Alerts <alerts@mysummitcharms.com>`. The domain
  must be verified in Resend before launch.
- `ALERT_REPLY_TO` — where replies go (`support@mysummitcharms.com`).
- `PUBLIC_API_BASE` — the public address of this API as hikers see it in email links
  (`https://mysummitcharms.com/api/permit-alerts`, the site's proxy to this Worker).
- `SOURCE_DELAY_MS` — gap between Recreation.gov requests (default 10,000 ms, matching its crawl delay).
  Requests carry an honest `SummitCharmsPermitAlerts` user agent.

## Deployment

The GitHub Actions deployment is idempotent. It creates the D1 database and four queues
when absent, resolves the live database ID into a temporary ignored config, applies D1
migrations, installs Worker secrets, and deploys the Worker. The placeholder
`database_id` in the committed config is never used for production deployment.

For a manual deployment with the two secrets exported in the environment:

```sh
npm run deploy:permit-poller
```

Configure these secrets before enabling the public tracker endpoint:

- `RESEND_API_KEY` (GitHub Actions secret of the same name)
- `TURNSTILE_SECRET_KEY`

Merging to `main` deploys. The deploy stops with "Missing required deployment secrets" until
`RESEND_API_KEY` is added to the repository's Actions secrets, and its health check waits for
`email_status: configured`. Sign-ups stay closed either way until `SIGNUPS_OPEN` is `"true"`.

## HTTP API

- `GET /permits` — supported inventory products
- `POST /trackers` — create an exact date/party-size tracker and email the confirmation link
Email links use the form `/?p=trackers/confirm&token=…` and `/?p=trackers/unsubscribe&u=…`, the same
`?p=<path>` form the site's proxy (`/api/permit-alerts?p=…`) uses, so no site rewrite rule is needed.

- `GET /trackers/confirm?token=…` — page with a "Confirm my alerts" button
- `POST /trackers/confirm?token=…` — activate the tracker (the button posts here)
- `GET /trackers/unsubscribe?u=…` — page with a "Stop my alerts" button
- `POST /trackers/unsubscribe?u=…` — stop every tracker for that address; also the target of
  mail apps' one-click unsubscribe (RFC 8058)
- `GET /trackers/manage` — inspect a tracker with a bearer management token
- `DELETE /trackers/manage` — cancel a tracker with the same token
- `GET /health` — database, poller, and email configuration health

Tracker responses never expose the full email address. All responses use `no-store`.

## Email alerts (December 2026)

### Why email, not texts

- **Cost grows with every subscriber on texts, not on email.** Twilio's US toll-free texts cost about
  $0.0083 plus a $0.003 to $0.0045 carrier fee each, Twilio Verify adds $0.05 per confirmed phone, and the
  number is $2.15 a month (Twilio pricing pages, read December 2, 2026). Resend's free plan covers 100
  emails a day and 3,000 a month; Pro is $20 a month for 50,000.
- **Email builds the list.** Every confirmed alert sign-up is an address the newsletter can ask to join;
  a phone number can't do that.
- **A plain poller, not an AI agent, does the checking.** One small API call every 5 minutes costs
  pennies and never forgets; an agent doing the same checks would cost far more and could miss a slot.

### Decisions

- **Double opt-in.** `POST /trackers` saves a `pending` tracker and emails a link. Only that link turns
  it `active`. The link carries its own `confirm_token`, separate from the `manage_token` the sign-up
  response returns to the browser, so nobody can sign up someone else's address and confirm it themselves.
- **Links never act on GET.** Email security scanners open links. The confirm and unsubscribe pages only
  show a button; the change happens on POST.
- **Unsubscribe stops everything for that address.** Every alert and follow-up carries a link plus
  `List-Unsubscribe` and `List-Unsubscribe-Post` headers for one-click unsubscribe. The token is stored
  plainly in `trackers.unsubscribe_token` because it can only stop email, never read or change a tracker.
- **Sent once.** Each Resend call carries `Idempotency-Key: permit-alert-<notification id>`, on top of
  the existing outbox, so a retried queue message can't send twice.
- **Retries.** Resend `429` (rate limit or the free plan's 100-a-day cap) and `5xx` are retried 5 times,
  60 seconds apart, then go to the dead-letter queue. If a busy day passes 100 alerts, move to Resend Pro.
  The notification consumer runs at most 2 at a time to stay under Resend's request rate.
- **Why `phone_e164` is kept.** Rebuilding the `trackers` table on D1 to drop its `NOT NULL` would
  cascade-delete `tracker_dates`. Migration `0003_email_alerts.sql` adds `email`, `confirm_token_hash` and
  `unsubscribe_token` instead; email trackers store `''` in `phone_e164`.
- **Old text trackers stop.** Migration 0003 pauses any pending or active tracker without an email, and
  the sender cancels any alert for one. Twilio's account and number are untouched; this code no longer
  calls Twilio.

### What the sign-up page must send

The page at mysummitcharms.com/permit-alerts/ calls `POST /api/permit-alerts/trackers` with JSON:

```json
{
  "email": "hiker@example.com",
  "permit_id": "rec_gov_445860_day_use",
  "party_size": 2,
  "dates": ["2027-07-20", "2027-07-21"],
  "consent": true,
  "charm_offer_consent": false,
  "turnstile_token": "<Turnstile response>"
}
```

- Replace the phone field with an email field, and the texted-code step with a "Check your email" message.
- `consent: true` must come from a box that says the hiker agrees to permit alert emails.
- The response's `next` is `"check_email"`. There is no verify-code call any more (`/trackers/verify` is gone).
- The site's proxy must forward `GET` and `POST` for `?p=trackers/confirm` (with `token`) and
  `?p=trackers/unsubscribe` (with `u`), and pass the HTML response through.
- Terms, privacy and help pages should say email, not texts, and drop "Reply STOP".

### Before spring launch

1. Verify `mysummitcharms.com` in Resend (DNS records in Cloudflare) and create an API key for it.
2. Add `RESEND_API_KEY` to this repository's Actions secrets, then merge.
3. Update the sign-up, terms, privacy and help pages as above.
4. Send one test sign-up to an address you own and click through confirm and unsubscribe.
5. Set `SIGNUPS_OPEN` to `"true"`.

import { fetchAvailability, SourceResponseError } from "./adapters.js";
import { getPermitProduct } from "./catalog.js";

// Plain, conservative address check. Resend and the confirmation email are the real test:
// a tracker never turns active until the hiker clicks the link we email them.
const EMAIL_RE = /^[^\s@<>"'(),;:\\]+@[^\s@<>"'(),;:\\]+\.[A-Za-z]{2,}$/;
const MAX_EMAIL_LENGTH = 254;
const RESEND_API_URL = "https://api.resend.com/emails";
const DEFAULT_PUBLIC_API_BASE = "https://mysummitcharms.com/api/permit-alerts";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const encoder = new TextEncoder();

const isoNow = (now = new Date()) => now.toISOString();
const dateOnly = (now = new Date()) => isoNow(now).slice(0, 10);

const resultRows = (result) => result?.results || [];
const changedRows = (result) => result?.meta?.changes || 0;

const validCalendarDate = (value) => {
  if (!DATE_RE.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const addUtcDays = (date, days) => {
  const copy = new Date(date.getTime());
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
};

export const normalizeEmail = (value) => {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (email.length < 6 || email.length > MAX_EMAIL_LENGTH || !EMAIL_RE.test(email)) return null;
  return email;
};

export const validateTrackerInput = (body, now = new Date()) => {
  if (!body || typeof body !== "object") return { ok: false, error: "Request body must be JSON." };
  const email = normalizeEmail(body.email);
  if (!email) return { ok: false, error: "email must be a valid email address." };
  const product = getPermitProduct(body.permit_id);
  if (!product) return { ok: false, error: "Unknown or unsupported permit_id." };
  if (!Number.isInteger(body.party_size) || body.party_size < 1 || body.party_size > product.max_party_size) {
    return { ok: false, error: `party_size must be between 1 and ${product.max_party_size}.` };
  }
  if (!Array.isArray(body.dates) || body.dates.length < 1 || body.dates.length > 31) {
    return { ok: false, error: "dates must contain between 1 and 31 dates." };
  }
  if (body.consent !== true) return { ok: false, error: "Explicit email consent is required." };

  const today = dateOnly(now);
  const lastAllowed = dateOnly(addUtcDays(now, 366));
  const dates = [...new Set(body.dates)];
  if (dates.some((date) => !validCalendarDate(date) || date < today || date > lastAllowed)) {
    return { ok: false, error: `Each date must be valid and between ${today} and ${lastAllowed}.` };
  }
  dates.sort();
  return {
    ok: true,
    value: {
      email,
      permit_id: product.id,
      party_size: body.party_size,
      dates,
      charm_offer_consent: body.charm_offer_consent === true
    }
  };
};

const randomToken = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
};

export const hashToken = async (token) => {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
};

export const maskEmail = (email) => {
  const normalized = normalizeEmail(email);
  if (!normalized) return "redacted";
  const [local, domain] = normalized.split("@");
  return `${local.slice(0, 1)}***@${domain}`;
};

// Email links use the ?p=<path> form, which both the site's proxy (/api/permit-alerts?p=...) and
// this Worker's own root URL understand, so no rewrite rule is needed on the site.
const publicApiBase = (env) => (env?.PUBLIC_API_BASE || DEFAULT_PUBLIC_API_BASE).replace(/\/+$/, "");
export const confirmUrl = (env, confirmToken) =>
  `${publicApiBase(env)}?p=trackers/confirm&token=${encodeURIComponent(confirmToken)}`;
export const unsubscribeUrl = (env, unsubscribeToken) =>
  `${publicApiBase(env)}?p=trackers/unsubscribe&u=${encodeURIComponent(unsubscribeToken)}`;

const escapeHtml = (value) => String(value)
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;").replaceAll("'", "&#39;");

const displayDate = (date) => new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", year: "numeric", timeZone: "UTC"
}).format(new Date(`${date}T00:00:00.000Z`));

const emailHtml = (paragraphs, footer) => `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;color:#1f2a24;line-height:1.5;max-width:560px;margin:0 auto;padding:16px">${
  paragraphs.map((p) => `<p>${p}</p>`).join("")
}<hr style="border:none;border-top:1px solid #d8ded9;margin:24px 0"><p style="font-size:12px;color:#5c6b62">${footer}</p></body></html>`;

// Alert email. Subject leads with the facts so it can be acted on from a lock screen.
export const alertEmail = ({ product, date, partySize, remaining, unsubscribe }) => {
  const spots = `${remaining} spot${remaining === 1 ? "" : "s"}`;
  const when = displayDate(date);
  const subject = `Permit open: ${product.name}, ${when} (${spots})`;
  const safety = product.safety_notice ? `Safety: ${product.safety_notice}` : null;
  const text = [
    `${spots} just opened for ${product.name} on ${when}. Your party: ${partySize}.`,
    `Book fast on Recreation.gov, these go in minutes: ${product.booking_url}`,
    safety,
    "",
    "You get this because you asked Summit Charms for permit alerts on this date.",
    `Stop these alerts: ${unsubscribe}`
  ].filter((line) => line !== null).join("\n");
  const html = emailHtml([
    `<strong>${escapeHtml(spots)}</strong> just opened for <strong>${escapeHtml(product.name)}</strong> on <strong>${escapeHtml(when)}</strong>. Your party: ${escapeHtml(partySize)}.`,
    `<a href="${escapeHtml(product.booking_url)}">Book on Recreation.gov</a>. These go in minutes.`,
    ...(safety ? [escapeHtml(safety)] : [])
  ], `You get this because you asked Summit Charms for permit alerts on this date. <a href="${escapeHtml(unsubscribe)}">Stop these alerts</a>.`);
  return { subject, text, html };
};

export const confirmationEmail = ({ product, dates, partySize, confirm }) => {
  const list = dates.map(displayDate).join(", ");
  const subject = `Confirm your ${product.name} permit alerts`;
  const text = [
    `Tap to turn on alerts for ${product.name} (party of ${partySize}) on: ${list}.`,
    `Confirm: ${confirm}`,
    "",
    "If you didn't ask for this, ignore this email and nothing will be sent."
  ].join("\n");
  const html = emailHtml([
    `Tap below to turn on alerts for <strong>${escapeHtml(product.name)}</strong> (party of ${escapeHtml(partySize)}) on ${escapeHtml(list)}.`,
    `<a href="${escapeHtml(confirm)}" style="display:inline-block;background:#04321B;color:#ffffff;padding:12px 20px;border-radius:6px;text-decoration:none">Confirm my alerts</a>`
  ], "If you didn't ask for this, ignore this email and nothing will be sent.");
  return { subject, text, html };
};

// One Resend call. Idempotency-Key makes a retried queue message safe: Resend sends once per key.
export const sendResendEmail = async (env, { to, subject, text, html, headers = {}, idempotencyKey }, fetchImpl = fetch) => {
  const { RESEND_API_KEY: apiKey, ALERT_FROM_EMAIL: from } = env;
  if (!apiKey || !from) throw new Error("Resend email is not configured");
  const requestHeaders = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json"
  };
  if (idempotencyKey) requestHeaders["Idempotency-Key"] = idempotencyKey;
  const payload = { from, to: [to], subject, text, html };
  if (env.ALERT_REPLY_TO) payload.reply_to = env.ALERT_REPLY_TO;
  if (Object.keys(headers).length) payload.headers = headers;
  const response = await fetchImpl(RESEND_API_URL, {
    method: "POST",
    headers: requestHeaders,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(`Resend returned ${response.status}: ${data.message || "send failed"}`);
    // 422 is a bad recipient or payload: retrying will not help. 429 (rate or daily quota)
    // and 5xx are retried by the queue, then land in the dead-letter queue.
    error.code = response.status === 422 ? "invalid_recipient" : `resend_${response.status}`;
    error.retryable = response.status !== 422;
    throw error;
  }
  return data.id || null;
};

const oneClickHeaders = (url) => ({
  "List-Unsubscribe": `<${url}>`,
  "List-Unsubscribe-Post": "List-Unsubscribe=One-Click"
});

export const crossesPartyThreshold = (previousRemaining, currentRemaining, partySize) =>
  Number.isInteger(previousRemaining) && previousRemaining < partySize && currentRemaining >= partySize;

const insertNotification = async (env, { eventId, trackerId, now = new Date() }) => {
  const notificationId = crypto.randomUUID();
  const createdAt = isoNow(now);
  const result = await env.DB.prepare(
    `INSERT OR IGNORE INTO notifications
      (id, event_id, tracker_id, status, attempts, created_at, updated_at)
     VALUES (?, ?, ?, 'queued', 0, ?, ?)`
  ).bind(notificationId, eventId, trackerId, createdAt, createdAt).run();

  if (changedRows(result) > 0) {
    await env.NOTIFICATION_QUEUE.send({ type: "notification", notification_id: notificationId });
    return notificationId;
  }
  return null;
};

const enqueueCurrentMatches = async (env, trackerId, permitId, partySize, dates, now = new Date()) => {
  if (!env.NOTIFICATION_QUEUE) return;
  for (const date of dates) {
    const snapshot = await env.DB.prepare(
      "SELECT remaining, observed_at FROM availability_snapshots WHERE permit_id = ? AND date = ?"
    ).bind(permitId, date).first();
    if (!snapshot || snapshot.remaining < partySize) continue;
    const eventId = `snapshot:${permitId}:${date}:${snapshot.observed_at}`;
    await env.DB.prepare(
      `INSERT OR IGNORE INTO availability_events
        (id, permit_id, date, previous_remaining, current_remaining, detected_at, event_type)
       VALUES (?, ?, ?, NULL, ?, ?, 'current_match')`
    ).bind(eventId, permitId, date, snapshot.remaining, isoNow(now)).run();
    await insertNotification(env, { eventId, trackerId, now });
  }
};

export const createTracker = async (env, input, now = new Date(), { status = "pending" } = {}) => {
  if (!new Set(["pending", "active"]).has(status)) throw new TypeError(`Invalid initial tracker status: ${status}`);
  const trackerId = crypto.randomUUID();
  const manageToken = randomToken();
  const tokenHash = await hashToken(manageToken);
  const unsubscribeToken = randomToken();
  // Separate from the manage token on purpose: the sign-up response hands the manage token to
  // the browser, so only this emailed token can prove the hiker owns the address.
  const confirmToken = randomToken();
  const confirmTokenHash = await hashToken(confirmToken);
  const timestamp = isoNow(now);
  // phone_e164 stays NOT NULL from the original text-message schema; email trackers store ''.
  // See README "Why phone_e164 is kept".
  const statements = [
    env.DB.prepare(
      `INSERT INTO trackers
        (id, manage_token_hash, confirm_token_hash, phone_e164, email, unsubscribe_token, permit_id, party_size, status, consent_at, charm_offer_consent_at, created_at, updated_at)
       VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(trackerId, tokenHash, confirmTokenHash, input.email, unsubscribeToken, input.permit_id, input.party_size, status, timestamp,
      input.charm_offer_consent ? timestamp : null, timestamp, timestamp),
    ...input.dates.map((date) => env.DB.prepare(
      "INSERT INTO tracker_dates (tracker_id, date) VALUES (?, ?)"
    ).bind(trackerId, date))
  ];
  await env.DB.batch(statements);
  if (status === "active") {
    await enqueueCurrentMatches(env, trackerId, input.permit_id, input.party_size, input.dates, now);
  }
  return {
    id: trackerId,
    manage_token: manageToken,
    confirm_token: confirmToken,
    email_masked: maskEmail(input.email),
    permit_id: input.permit_id,
    party_size: input.party_size,
    dates: input.dates,
    status,
    created_at: timestamp
  };
};

// Never return confirm_token to the browser: the worker strips it before responding.
export const sendConfirmation = async (env, input, confirmToken, fetchImpl = fetch) => {
  const product = getPermitProduct(input.permit_id);
  if (!product) throw new TypeError(`Unsupported permit: ${input.permit_id}`);
  const message = confirmationEmail({
    product, dates: input.dates, partySize: input.party_size, confirm: confirmUrl(env, confirmToken)
  });
  return sendResendEmail(env, { to: input.email, ...message }, fetchImpl);
};

// Double opt-in: the link in the confirmation email is the only way a tracker turns active.
export const confirmTracker = async (env, token, { now = new Date() } = {}) => {
  if (typeof token !== "string" || token.length < 20) return { confirmed: false, reason: "invalid_token" };
  const tokenHash = await hashToken(token);
  const tracker = await env.DB.prepare(
    "SELECT id, permit_id, party_size, status FROM trackers WHERE confirm_token_hash = ?"
  ).bind(tokenHash).first();
  if (!tracker || tracker.status === "cancelled") return { confirmed: false, reason: "not_found" };
  if (tracker.status === "active") return { confirmed: true, status: "active" };
  if (tracker.status !== "pending") return { confirmed: false, reason: tracker.status };

  await env.DB.prepare(
    "UPDATE trackers SET status = 'active', updated_at = ? WHERE id = ? AND status = 'pending'"
  ).bind(isoNow(now), tracker.id).run();
  const dates = resultRows(await env.DB.prepare(
    "SELECT date FROM tracker_dates WHERE tracker_id = ? ORDER BY date"
  ).bind(tracker.id).all()).map((row) => row.date);
  await enqueueCurrentMatches(env, tracker.id, tracker.permit_id, tracker.party_size, dates, now);
  return { confirmed: true, status: "active" };
};

export const getTrackerByToken = async (env, token) => {
  const tokenHash = await hashToken(token);
  const tracker = await env.DB.prepare(
    `SELECT id, email, permit_id, party_size, status, created_at, updated_at
     FROM trackers WHERE manage_token_hash = ?`
  ).bind(tokenHash).first();
  if (!tracker) return null;
  const dates = resultRows(await env.DB.prepare(
    "SELECT date FROM tracker_dates WHERE tracker_id = ? ORDER BY date"
  ).bind(tracker.id).all()).map((row) => row.date);
  return {
    id: tracker.id,
    email_masked: maskEmail(tracker.email),
    permit_id: tracker.permit_id,
    party_size: tracker.party_size,
    dates,
    status: tracker.status,
    created_at: tracker.created_at,
    updated_at: tracker.updated_at
  };
};

export const cancelTrackerByToken = async (env, token, now = new Date()) => {
  const tokenHash = await hashToken(token);
  const result = await env.DB.prepare(
    "UPDATE trackers SET status = 'cancelled', updated_at = ? WHERE manage_token_hash = ? AND status != 'cancelled'"
  ).bind(isoNow(now), tokenHash).run();
  return changedRows(result) > 0;
};

// The one-click unsubscribe link in every email. It stops every tracker for that address,
// because a hiker who says "stop" means all of our email, not one date.
export const unsubscribeByToken = async (env, unsubscribeToken, now = new Date()) => {
  if (typeof unsubscribeToken !== "string" || unsubscribeToken.length < 20) return false;
  const tracker = await env.DB.prepare(
    "SELECT email FROM trackers WHERE unsubscribe_token = ?"
  ).bind(unsubscribeToken).first();
  if (!tracker?.email) return false;
  await env.DB.prepare(
    "UPDATE trackers SET status = 'cancelled', updated_at = ? WHERE email = ? AND status != 'cancelled'"
  ).bind(isoNow(now), tracker.email).run();
  return true;
};

export const activePermitIds = async (env, now = new Date()) => {
  const rows = resultRows(await env.DB.prepare(
    `SELECT DISTINCT t.permit_id
     FROM trackers t JOIN tracker_dates d ON d.tracker_id = t.id
     WHERE t.status = 'active' AND d.date >= ?`
  ).bind(dateOnly(now)).all());
  return rows.map((row) => row.permit_id).filter((id) => getPermitProduct(id));
};

export const pauseExpiredTrackers = async (env, now = new Date()) => {
  const result = await env.DB.prepare(
    `UPDATE trackers
     SET status = 'paused', updated_at = ?
     WHERE status = 'active'
       AND NOT EXISTS (
         SELECT 1 FROM tracker_dates d
         WHERE d.tracker_id = trackers.id AND d.date >= ?
       )`
  ).bind(isoNow(now), dateOnly(now)).run();
  return changedRows(result);
};

const activeDatesForPermit = async (env, permitId, now = new Date()) => {
  const rows = resultRows(await env.DB.prepare(
    `SELECT DISTINCT d.date
     FROM trackers t JOIN tracker_dates d ON d.tracker_id = t.id
     WHERE t.status = 'active' AND t.permit_id = ? AND d.date >= ?
     ORDER BY d.date`
  ).bind(permitId, dateOnly(now)).all());
  return rows.map((row) => row.date);
};

const groupDatesByMonth = (dates) => {
  const groups = new Map();
  for (const date of dates) {
    const month = `${date.slice(0, 7)}-01`;
    if (!groups.has(month)) groups.set(month, []);
    groups.get(month).push(date);
  }
  return groups;
};

const applyInventoryRecord = async (env, product, record, now = new Date()) => {
  const previous = await env.DB.prepare(
    "SELECT remaining FROM availability_snapshots WHERE permit_id = ? AND date = ?"
  ).bind(product.id, record.date).first();
  const observedAt = isoNow(now);
  await env.DB.prepare(
    `INSERT INTO availability_snapshots (permit_id, date, remaining, observed_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(permit_id, date) DO UPDATE SET remaining = excluded.remaining, observed_at = excluded.observed_at`
  ).bind(product.id, record.date, record.remaining, observedAt).run();

  // A tracker's first validated observation should alert when inventory is already
  // sufficient. Schema validation and exact date/product matching prevent floods.
  if ((!previous && record.remaining === 0) || (previous && record.remaining <= previous.remaining)) return 0;

  const previousRemaining = previous?.remaining ?? 0;

  const eventId = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO availability_events
      (id, permit_id, date, previous_remaining, current_remaining, detected_at, event_type)
     VALUES (?, ?, ?, ?, ?, ?, 'inventory_increase')`
  ).bind(eventId, product.id, record.date, previous ? previous.remaining : null, record.remaining, observedAt).run();

  const trackers = resultRows(await env.DB.prepare(
    `SELECT t.id
     FROM trackers t JOIN tracker_dates d ON d.tracker_id = t.id
     WHERE t.status = 'active' AND t.permit_id = ? AND d.date = ?
       AND t.party_size > ? AND t.party_size <= ?`
  ).bind(product.id, record.date, previousRemaining, record.remaining).all());

  let queued = 0;
  for (const tracker of trackers) {
    if (await insertNotification(env, { eventId, trackerId: tracker.id, now })) queued += 1;
  }
  return queued;
};

const startPollRun = async (env, product, now) => {
  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO poll_runs (id, permit_id, status, started_at)
     VALUES (?, ?, 'running', ?)`
  ).bind(id, product.id, isoNow(now)).run();
  return id;
};

const finishPollRun = async (env, runId, fields, now) => {
  await env.DB.prepare(
    `UPDATE poll_runs SET status = ?, completed_at = ?, http_status = ?, inventory_count = ?,
      notifications_queued = ?, error_code = ?, error_message = ? WHERE id = ?`
  ).bind(
    fields.status,
    isoNow(now),
    fields.httpStatus ?? null,
    fields.inventoryCount ?? 0,
    fields.notificationsQueued ?? 0,
    fields.errorCode ?? null,
    fields.errorMessage?.slice(0, 500) ?? null,
    runId
  ).run();
};

// Recreation.gov asks automated visitors to wait 10 seconds between requests.
export const SOURCE_DELAY_MS = 10_000;
export const sourceDelayMs = (env) => {
  const value = Number.parseInt(env?.SOURCE_DELAY_MS ?? "", 10);
  return Number.isInteger(value) && value >= 0 ? value : SOURCE_DELAY_MS;
};
const sleep = (ms) => (ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve());

export const pollPermit = async (env, permitId, {
  now = new Date(),
  fetchImpl = fetch,
  delayMs = sourceDelayMs(env)
} = {}) => {
  const product = getPermitProduct(permitId);
  if (!product) throw new Error(`Unsupported permit: ${permitId}`);
  const runId = await startPollRun(env, product, now);
  let inventoryCount = 0;
  let notificationsQueued = 0;
  let lastHttpStatus = null;
  try {
    const dates = await activeDatesForPermit(env, permitId, now);
    let first = true;
    for (const [month, monthDates] of groupDatesByMonth(dates)) {
      if (!first) await sleep(delayMs);
      first = false;
      const result = await fetchAvailability(product, month, monthDates, fetchImpl);
      lastHttpStatus = result.httpStatus;
      inventoryCount += result.records.length;
      for (const record of result.records) {
        notificationsQueued += await applyInventoryRecord(env, product, record, now);
      }
    }
    await finishPollRun(env, runId, {
      status: "succeeded", httpStatus: lastHttpStatus,
      inventoryCount, notificationsQueued
    }, now);
    return { run_id: runId, permit_id: permitId, status: "succeeded", inventory_count: inventoryCount, notifications_queued: notificationsQueued };
  } catch (error) {
    await finishPollRun(env, runId, {
      status: "failed",
      httpStatus: error instanceof SourceResponseError ? error.httpStatus : lastHttpStatus,
      inventoryCount,
      notificationsQueued,
      errorCode: error instanceof SourceResponseError ? error.code : "unexpected_error",
      errorMessage: error.message
    }, now);
    throw error;
  }
};

export const deliverNotification = async (env, notificationId, { now = new Date(), fetchImpl = fetch } = {}) => {
  const claimed = await env.DB.prepare(
    `UPDATE notifications SET status = 'sending', attempts = attempts + 1, updated_at = ?
     WHERE id = ? AND status IN ('queued', 'retry')`
  ).bind(isoNow(now), notificationId).run();
  if (changedRows(claimed) === 0) return { status: "skipped" };

  const row = await env.DB.prepare(
    `SELECT n.id, t.email, t.unsubscribe_token, t.party_size, t.status AS tracker_status,
      e.permit_id, e.date, e.current_remaining
     FROM notifications n
     JOIN trackers t ON t.id = n.tracker_id
     JOIN availability_events e ON e.id = n.event_id
     WHERE n.id = ?`
  ).bind(notificationId).first();
  // Old text-message trackers have no email; they were paused by migration 0003 and get nothing.
  if (!row || row.tracker_status !== "active" || !row.email) {
    await env.DB.prepare(
      "UPDATE notifications SET status = 'cancelled', updated_at = ? WHERE id = ?"
    ).bind(isoNow(now), notificationId).run();
    return { status: "cancelled" };
  }
  const product = getPermitProduct(row.permit_id);
  if (!product) throw new Error(`Notification references unsupported permit: ${row.permit_id}`);
  const unsubscribe = unsubscribeUrl(env, row.unsubscribe_token);
  const message = alertEmail({
    product, date: row.date, partySize: row.party_size, remaining: row.current_remaining, unsubscribe
  });
  try {
    const providerId = await sendResendEmail(env, {
      to: row.email,
      ...message,
      headers: oneClickHeaders(unsubscribe),
      idempotencyKey: `permit-alert-${notificationId}`
    }, fetchImpl);
    await env.DB.prepare(
      `UPDATE notifications SET status = 'sent', provider_message_id = ?, sent_at = ?,
        updated_at = ?, last_error = NULL WHERE id = ?`
    ).bind(providerId, isoNow(now), isoNow(now), notificationId).run();
    return { status: "sent", provider_message_id: providerId };
  } catch (error) {
    if (error.retryable === false) {
      await env.DB.prepare(
        "UPDATE notifications SET status = 'cancelled', last_error = ?, updated_at = ? WHERE id = ?"
      ).bind(error.message.slice(0, 500), isoNow(now), notificationId).run();
      return { status: "cancelled", reason: error.code };
    }
    await env.DB.prepare(
      `UPDATE notifications SET status = 'retry', last_error = ?, updated_at = ? WHERE id = ?`
    ).bind(error.message.slice(0, 500), isoNow(now), notificationId).run();
    throw error;
  }
};

export const healthSnapshot = async (env, now = new Date()) => {
  const active = await env.DB.prepare(
    `SELECT COUNT(DISTINCT t.id) AS count
     FROM trackers t JOIN tracker_dates d ON d.tracker_id = t.id
     WHERE t.status = 'active' AND d.date >= ?`
  ).bind(dateOnly(now)).first();
  const lastSuccess = await env.DB.prepare(
    "SELECT MAX(completed_at) AS completed_at FROM poll_runs WHERE status = 'succeeded'"
  ).first();
  const lastFailure = await env.DB.prepare(
    "SELECT permit_id, completed_at, error_code FROM poll_runs WHERE status = 'failed' ORDER BY completed_at DESC LIMIT 1"
  ).first();
  const activeCount = active?.count || 0;
  const lastSuccessAt = lastSuccess?.completed_at || null;
  const staleAfter = new Date(now.getTime() - 20 * 60 * 1000).toISOString();
  const pollerStatus = activeCount === 0 ? "idle" : lastSuccessAt && lastSuccessAt >= staleAfter ? "operational" : "degraded";
  return {
    status: pollerStatus === "degraded" ? "degraded" : "healthy",
    poller_status: pollerStatus,
    database_status: "operational",
    email_status: env.RESEND_API_KEY && env.ALERT_FROM_EMAIL ? "configured" : "not_configured",
    active_trackers: activeCount,
    last_success_at: lastSuccessAt,
    last_failure: lastFailure || null,
    checked_at: isoNow(now)
  };
};

// One optional follow-up email, sent only to hikers who ticked the separate charm-offer box,
// a few days after their last requested permit date. Off unless CHARM_FOLLOWUP_ENABLED is "true".
// It is a marketing email: before switching it on, set CHARM_FOLLOWUP_POSTAL_ADDRESS (US CAN-SPAM).
export const CHARM_FOLLOWUP_URL = "https://mysummitcharms.com/?utm_source=email&utm_medium=permit_alert&utm_campaign=permit_followup";

export const charmFollowupEmail = (product, { unsubscribe, postalAddress = "" } = {}) => {
  const place = product.place || product.name;
  const subject = `How was ${place}?`;
  const footerText = `${postalAddress ? `${postalAddress}. ` : ""}Stop these emails: ${unsubscribe}`;
  const text = [
    `Summit Charms: hope your ${place} trip was a great one!`,
    `Got a summit photo? We turn it into a pack charm cut to your outline: ${CHARM_FOLLOWUP_URL}`,
    "",
    footerText
  ].join("\n");
  const html = emailHtml([
    `Hope your ${escapeHtml(place)} trip was a great one!`,
    `Got a summit photo? We turn it into a pack charm cut to your outline. <a href="${escapeHtml(CHARM_FOLLOWUP_URL)}">See Summit Charms</a>.`
  ], `${postalAddress ? `${escapeHtml(postalAddress)}. ` : ""}<a href="${escapeHtml(unsubscribe)}">Stop these emails</a>.`);
  return { subject, text, html };
};

export const isFollowupWindow = (now = new Date()) => now.getUTCHours() === 17 && now.getUTCMinutes() < 5;

export const sendCharmFollowups = async (env, { now = new Date(), fetchImpl = fetch, limit = 50 } = {}) => {
  if (env.CHARM_FOLLOWUP_ENABLED !== "true") return 0;
  const today = dateOnly(now);
  const earliest = dateOnly(addUtcDays(now, -14));
  const latest = dateOnly(addUtcDays(now, -2));
  const due = resultRows(await env.DB.prepare(
    `SELECT t.id, t.email, t.unsubscribe_token, t.permit_id, MAX(d.date) AS last_date
     FROM trackers t JOIN tracker_dates d ON d.tracker_id = t.id
     WHERE t.charm_offer_consent_at IS NOT NULL AND t.charm_offer_sent_at IS NULL
       AND t.status IN ('active', 'paused') AND t.email IS NOT NULL
     GROUP BY t.id
     HAVING last_date BETWEEN ? AND ? AND last_date < ?
     LIMIT ?`
  ).bind(earliest, latest, today, limit).all());
  const sentEmails = new Set();
  let sent = 0;
  for (const row of due) {
    const product = getPermitProduct(row.permit_id);
    // One follow-up per address, even when someone tracked several permits.
    const skip = !product || sentEmails.has(row.email);
    if (!skip) {
      const unsubscribe = unsubscribeUrl(env, row.unsubscribe_token);
      try {
        await sendResendEmail(env, {
          to: row.email,
          ...charmFollowupEmail(product, { unsubscribe, postalAddress: env.CHARM_FOLLOWUP_POSTAL_ADDRESS || "" }),
          headers: oneClickHeaders(unsubscribe),
          idempotencyKey: `charm-followup-${row.id}`
        }, fetchImpl);
        sent += 1;
        sentEmails.add(row.email);
      } catch (error) {
        console.error("Charm follow-up failed", { tracker_id: row.id, code: error.code || null });
        if (error.retryable !== false) continue;
      }
    }
    await env.DB.prepare(
      "UPDATE trackers SET charm_offer_sent_at = ?, updated_at = ? WHERE email = ? AND charm_offer_consent_at IS NOT NULL AND charm_offer_sent_at IS NULL"
    ).bind(isoNow(now), isoNow(now), row.email).run();
  }
  return sent;
};

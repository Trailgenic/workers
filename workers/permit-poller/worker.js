import { publicPermitCatalog } from "./catalog.js";
import {
  activePermitIds,
  cancelTrackerByToken,
  confirmTracker,
  createTracker,
  deliverNotification,
  getTrackerByToken,
  healthSnapshot,
  pauseExpiredTrackers,
  isFollowupWindow,
  pollPermit,
  sendCharmFollowups,
  sendConfirmation,
  sourceDelayMs,
  unsubscribeByToken,
  validateTrackerInput
} from "./service.js";
import { publicRedirect } from "./public-site.js";

const JSON_TYPE = "application/json; charset=utf-8";

const allowedOrigins = (env) => new Set(
  (env.ALLOWED_ORIGINS || "https://mysummitcharms.com")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean)
);

const corsHeaders = (request, env) => {
  const origin = request.headers.get("Origin");
  if (!origin || !allowedOrigins(env).has(origin)) return { Vary: "Origin" };
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Authorization,Content-Type",
    Vary: "Origin"
  };
};

const json = (request, env, body, status = 200) => new Response(JSON.stringify(body, null, 2), {
  status,
  headers: {
    "Content-Type": JSON_TYPE,
    "Cache-Control": "no-store",
    ...corsHeaders(request, env)
  }
});

// Sign-ups stay closed until SIGNUPS_OPEN is set to "true" (the off-season switch).
export const signupsOpen = (env) => env.SIGNUPS_OPEN === "true";

const readJson = async (request) => {
  try { return await request.json(); }
  catch { return null; }
};

const bearerToken = (request) => {
  const value = request.headers.get("Authorization") || "";
  return value.startsWith("Bearer ") ? value.slice(7).trim() : null;
};

const verifyTurnstile = async (request, env, token) => {
  if (env.REQUIRE_TURNSTILE === "false") return true;
  if (!env.TURNSTILE_SECRET_KEY || !token) return false;
  const form = new FormData();
  form.set("secret", env.TURNSTILE_SECRET_KEY);
  form.set("response", token);
  const remoteIp = request.headers.get("CF-Connecting-IP");
  if (remoteIp) form.set("remoteip", remoteIp);
  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(10_000)
  });
  if (!response.ok) return false;
  const result = await response.json();
  return result.success === true;
};

const HTML_TYPE = "text/html; charset=utf-8";

// Small pages for the links in our emails. A GET only shows a button; the change happens on
// POST, so email scanners that open links can't confirm or unsubscribe anyone by accident.
const page = (title, body, status = 200) => new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title} | Summit Charms</title></head><body style="font-family:Arial,Helvetica,sans-serif;color:#1f2a24;max-width:520px;margin:48px auto;padding:0 16px;line-height:1.5"><h1 style="color:#04321B;font-size:24px">${title}</h1>${body}</body></html>`, {
  status,
  headers: { "Content-Type": HTML_TYPE, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" }
});

const button = (label) => `<form method="post"><button type="submit" style="background:#04321B;color:#fff;border:0;border-radius:6px;padding:12px 20px;font-size:16px;cursor:pointer">${label}</button></form>`;

const formToken = async (request, url, name) => {
  const fromQuery = url.searchParams.get(name);
  if (fromQuery) return fromQuery;
  const type = request.headers.get("Content-Type") || "";
  if (type.includes("application/x-www-form-urlencoded") || type.includes("multipart/form-data")) {
    const form = await request.formData().catch(() => null);
    const value = form?.get(name);
    return typeof value === "string" ? value : null;
  }
  return null;
};

const handleHttp = async (request, env) => {
  const url = new URL(request.url);
  // Email links arrive as /?p=trackers/confirm&token=... (the same form the site's proxy uses).
  const routed = url.pathname === "/" ? (url.searchParams.get("p") || "").replace(/^\/+|\/+$/g, "") : "";
  if (routed === "trackers/confirm" || routed === "trackers/unsubscribe") url.pathname = `/${routed}`;
  const origin = request.headers.get("Origin");
  if (origin && origin !== url.origin && !allowedOrigins(env).has(origin)) {
    return json(request, env, { error: "Origin not allowed." }, 403);
  }

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(request, env) });
  }

  if (request.method === "GET") {
    // The sign-up and policy pages live on mysummitcharms.com now.
    const target = publicRedirect(url.pathname);
    if (target) {
      return new Response(null, { status: 301, headers: { Location: target, "Cache-Control": "no-store" } });
    }
  }

  if (request.method === "GET" && url.pathname === "/health") {
    try {
      const health = await healthSnapshot(env);
      return json(request, env, { entity: "Summit Charms", service: "permit-cancellation-alerts", signups_open: signupsOpen(env), ...health }, health.status === "healthy" ? 200 : 503);
    } catch (error) {
      return json(request, env, {
        entity: "Summit Charms",
        service: "permit-cancellation-alerts",
        status: "unhealthy",
        database_status: "unavailable",
        checked_at: new Date().toISOString(),
        error: error.message
      }, 503);
    }
  }

  if (request.method === "GET" && url.pathname === "/permits") {
    return json(request, env, { permits: publicPermitCatalog() });
  }

  if (request.method === "POST" && url.pathname === "/trackers") {
    if (!signupsOpen(env)) {
      return json(request, env, { error: "Permit alerts are closed for the season. They open again in spring.", closed: true }, 503);
    }
    const body = await readJson(request);
    if (!await verifyTurnstile(request, env, body?.turnstile_token)) {
      return json(request, env, { error: "Human verification failed." }, 403);
    }
    const validation = validateTrackerInput(body);
    if (!validation.ok) return json(request, env, { error: validation.error }, 400);
    const tracker = await createTracker(env, validation.value);
    const { confirm_token: confirmToken, ...publicTracker } = tracker;
    try {
      await sendConfirmation(env, validation.value, confirmToken);
    } catch (error) {
      await cancelTrackerByToken(env, tracker.manage_token);
      throw error;
    }
    return json(request, env, {
      ok: true,
      next: "check_email",
      message: "Check your email and tap the link to turn on your alerts.",
      tracker: publicTracker,
      management: {
        method: "Authorization: Bearer <manage_token>",
        endpoint: `${url.origin}/trackers/manage`
      }
    }, 201);
  }

  if (url.pathname === "/trackers/confirm" && (request.method === "GET" || request.method === "POST")) {
    const token = await formToken(request, url, "token");
    if (!token) return page("Link not valid", "<p>This confirmation link is missing its code. Open the newest email from us and tap the button again.</p>", 400);
    if (request.method === "GET") {
      return page("Turn on your permit alerts", `<p>One tap and we'll email you the moment a spot opens on the dates you picked.</p>${button("Confirm my alerts")}`);
    }
    const result = await confirmTracker(env, token);
    return result.confirmed
      ? page("You're all set", "<p>Your permit alerts are on. When a spot opens, we'll email you right away. Book fast, they go in minutes.</p>")
      : page("Link not valid", "<p>This link has expired or was already used to stop alerts. Sign up again on the permit alerts page.</p>", 400);
  }

  if (url.pathname === "/trackers/unsubscribe" && (request.method === "GET" || request.method === "POST")) {
    const token = await formToken(request, url, "u");
    if (!token) return page("Link not valid", "<p>This link is missing its code.</p>", 400);
    if (request.method === "GET") {
      return page("Stop permit alerts?", `<p>We'll stop every permit alert sent to this email address.</p>${button("Stop my alerts")}`);
    }
    // Mail apps' one-click unsubscribe (RFC 8058) POSTs here too, with the code in the URL.
    await unsubscribeByToken(env, token);
    return page("Alerts stopped", "<p>You won't get any more permit alerts from us. You can sign up again any time.</p>");
  }

  if (url.pathname === "/trackers/manage" && (request.method === "GET" || request.method === "DELETE")) {
    const token = bearerToken(request);
    if (!token) return json(request, env, { error: "A tracker management token is required." }, 401);
    if (request.method === "GET") {
      const tracker = await getTrackerByToken(env, token);
      return tracker ? json(request, env, { tracker }) : json(request, env, { error: "Tracker not found." }, 404);
    }
    const cancelled = await cancelTrackerByToken(env, token);
    return cancelled ? json(request, env, { ok: true }) : json(request, env, { error: "Active tracker not found." }, 404);
  }

  return json(request, env, { error: "Not found." }, 404);
};

const handlePollMessage = async (message, env) => {
  const permitId = message.body?.permit_id;
  if (message.body?.type !== "poll" || typeof permitId !== "string") {
    throw new Error("Invalid poll message");
  }
  return pollPermit(env, permitId);
};

const handleNotificationMessage = async (message, env) => {
  const notificationId = message.body?.notification_id;
  if (message.body?.type !== "notification" || typeof notificationId !== "string") {
    throw new Error("Invalid notification message");
  }
  return deliverNotification(env, notificationId);
};

export default {
  async fetch(request, env) {
    try {
      return await handleHttp(request, env);
    } catch (error) {
      console.error("Permit alert HTTP error", { name: error.name, message: error.message });
      return json(request, env, { error: "Internal service error." }, 500);
    }
  },

  async scheduled(_controller, env, ctx) {
    ctx.waitUntil((async () => {
      const paused = await pauseExpiredTrackers(env);
      if (paused > 0) console.log("Paused expired permit trackers", { tracker_count: paused });
      if (isFollowupWindow()) {
        const followups = await sendCharmFollowups(env);
        if (followups > 0) console.log("Sent charm follow-ups", { count: followups });
      }
      const permitIds = await activePermitIds(env);
      if (permitIds.length === 0) return;
      await env.POLL_QUEUE.sendBatch(permitIds.map((permitId) => ({
        body: { type: "poll", permit_id: permitId }
      })));
      console.log("Scheduled permit polls", { permit_count: permitIds.length });
    })());
  },

  async queue(batch, env) {
    const isNotificationQueue = batch.queue === "trailgenic-permit-notifications";
    let polled = 0;
    for (const message of batch.messages) {
      try {
        // Keep at least the requested gap between Recreation.gov requests across a batch.
        if (!isNotificationQueue && polled++ > 0) {
          await new Promise((resolve) => setTimeout(resolve, sourceDelayMs(env)));
        }
        if (isNotificationQueue) await handleNotificationMessage(message, env);
        else await handlePollMessage(message, env);
        message.ack();
      } catch (error) {
        console.error("Permit queue message failed", {
          queue: batch.queue,
          message_id: message.id,
          name: error.name,
          code: error.code || null,
          message: error.message
        });
        message.retry({ delaySeconds: 60 });
      }
    }
  }
};

export { handleHttp };

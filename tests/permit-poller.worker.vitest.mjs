import { beforeEach, describe, expect, it } from "vitest";
import { env } from "cloudflare:test";
import migration from "../workers/permit-poller/migrations/0001_initial.sql?raw";
import charmFollowupMigration from "../workers/permit-poller/migrations/0002_charm_followup.sql?raw";
import emailMigration from "../workers/permit-poller/migrations/0003_email_alerts.sql?raw";
import {
  activePermitIds,
  cancelTrackerByToken,
  confirmTracker,
  createTracker,
  deliverNotification,
  getTrackerByToken,
  healthSnapshot,
  pauseExpiredTrackers,
  pollPermit,
  sendCharmFollowups,
  unsubscribeByToken
} from "../workers/permit-poller/service.js";

const resetDatabase = async () => {
  await env.DB.exec(`
    DROP TABLE IF EXISTS notifications;
    DROP TABLE IF EXISTS availability_events;
    DROP TABLE IF EXISTS availability_snapshots;
    DROP TABLE IF EXISTS tracker_dates;
    DROP TABLE IF EXISTS trackers;
    DROP TABLE IF EXISTS poll_runs;
  `);
  const stripComments = (sql) => sql.replace(/^--.*$/gm, "");
  for (const statement of `${migration};${stripComments(charmFollowupMigration)};${stripComments(emailMigration)}`.split(";").map((part) => part.trim()).filter(Boolean)) {
    await env.DB.prepare(statement).run();
  }
};

const trackerInput = (partySize) => ({
  email: partySize === 1 ? "one@example.com" : "two@example.com",
  permit_id: "rec_gov_445860_day_use",
  party_size: partySize,
  dates: ["2026-07-20"]
});

const inyoFetch = (remaining) => async () => new Response(JSON.stringify({
  payload: {
    "2026-07-20": {
      "406": {
        quota_usage_by_member_daily: { total: 100, remaining },
        is_walkup: false
      }
    }
  }
}), { status: 200, headers: { "Content-Type": "application/json" } });

describe("permit cancellation service with D1", () => {
  let queued;
  let serviceEnv;

  beforeEach(async () => {
    await resetDatabase();
    queued = [];
    serviceEnv = {
      DB: env.DB,
      NOTIFICATION_QUEUE: {
        send: async (body) => queued.push(body)
      }
    };
  });

  it("alerts only trackers whose party threshold was crossed", async () => {
    await createTracker(serviceEnv, trackerInput(1), new Date("2026-07-19T12:00:00Z"), { status: "active" });
    await createTracker(serviceEnv, trackerInput(2), new Date("2026-07-19T12:00:00Z"), { status: "active" });

    const first = await pollPermit(serviceEnv, "rec_gov_445860_day_use", {
      now: new Date("2026-07-19T12:05:00Z"),
      fetchImpl: inyoFetch(1)
    });
    expect(first.notifications_queued).toBe(1);
    expect(queued).toHaveLength(1);

    const second = await pollPermit(serviceEnv, "rec_gov_445860_day_use", {
      now: new Date("2026-07-19T12:10:00Z"),
      fetchImpl: inyoFetch(2)
    });
    expect(second.notifications_queued).toBe(1);
    expect(queued).toHaveLength(2);

    const unchanged = await pollPermit(serviceEnv, "rec_gov_445860_day_use", {
      now: new Date("2026-07-19T12:15:00Z"),
      fetchImpl: inyoFetch(2)
    });
    expect(unchanged.notifications_queued).toBe(0);
    expect(queued).toHaveLength(2);

    const notifications = await env.DB.prepare(
      "SELECT status FROM notifications ORDER BY created_at"
    ).all();
    expect(notifications.results.map((row) => row.status)).toEqual(["queued", "queued"]);
  });

  it("preserves the last good snapshot when the provider schema changes", async () => {
    await createTracker(serviceEnv, trackerInput(1), new Date("2026-07-19T12:00:00Z"), { status: "active" });
    await pollPermit(serviceEnv, "rec_gov_445860_day_use", {
      now: new Date("2026-07-19T12:05:00Z"),
      fetchImpl: inyoFetch(2)
    });
    queued.length = 0;

    await expect(pollPermit(serviceEnv, "rec_gov_445860_day_use", {
      now: new Date("2026-07-19T12:10:00Z"),
      fetchImpl: async () => new Response(JSON.stringify({ changed: true }), { status: 200 })
    })).rejects.toMatchObject({ code: "invalid_schema" });

    const snapshot = await env.DB.prepare(
      "SELECT remaining FROM availability_snapshots WHERE permit_id = ? AND date = ?"
    ).bind("rec_gov_445860_day_use", "2026-07-20").first();
    expect(snapshot.remaining).toBe(2);
    expect(queued).toHaveLength(0);
    const failed = await env.DB.prepare(
      "SELECT error_code FROM poll_runs WHERE status = 'failed' ORDER BY started_at DESC LIMIT 1"
    ).first();
    expect(failed.error_code).toBe("invalid_schema");
  });

  it("uses bearer management tokens without exposing the email address", async () => {
    const created = await createTracker(serviceEnv, trackerInput(1), new Date("2026-07-19T12:00:00Z"));
    const tracker = await getTrackerByToken(serviceEnv, created.manage_token);
    expect(tracker.email_masked).toBe("o***@example.com");
    expect(tracker).not.toHaveProperty("email");
    expect(await cancelTrackerByToken(serviceEnv, created.manage_token)).toBe(true);
    expect((await getTrackerByToken(serviceEnv, created.manage_token)).status).toBe("cancelled");
  });

  it("keeps a tracker pending until the emailed link confirms it, and the manage token can't", async () => {
    const created = await createTracker(serviceEnv, trackerInput(1), new Date("2026-07-19T12:00:00Z"));
    expect(created.status).toBe("pending");
    expect(created.confirm_token).not.toBe(created.manage_token);
    expect(await confirmTracker(serviceEnv, created.manage_token)).toEqual({ confirmed: false, reason: "not_found" });
    expect((await getTrackerByToken(serviceEnv, created.manage_token)).status).toBe("pending");
    expect(await confirmTracker(serviceEnv, created.confirm_token, { now: new Date("2026-07-19T12:01:00Z") }))
      .toEqual({ confirmed: true, status: "active" });
    expect((await getTrackerByToken(serviceEnv, created.manage_token)).status).toBe("active");
    expect(await confirmTracker(serviceEnv, created.confirm_token)).toEqual({ confirmed: true, status: "active" });
  });

  it("delivers one Resend email per notification, with one-click unsubscribe", async () => {
    await createTracker(serviceEnv, trackerInput(1), new Date("2026-07-19T12:00:00Z"), { status: "active" });
    await pollPermit(serviceEnv, "rec_gov_445860_day_use", {
      now: new Date("2026-07-19T12:05:00Z"),
      fetchImpl: inyoFetch(2)
    });
    const notificationId = queued[0].notification_id;
    let sends = 0;
    let request;
    const deliveryEnv = {
      ...serviceEnv,
      RESEND_API_KEY: "re_test",
      ALERT_FROM_EMAIL: "Summit Charms Permit Alerts <alerts@example.com>",
      ALERT_REPLY_TO: "support@example.com"
    };
    const sent = await deliverNotification(deliveryEnv, notificationId, {
      now: new Date("2026-07-19T12:06:00Z"),
      fetchImpl: async (url, init) => {
        sends += 1;
        request = { url, headers: init.headers, body: JSON.parse(init.body) };
        return new Response(JSON.stringify({ id: "email_test" }), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }
    });
    expect(sent).toEqual({ status: "sent", provider_message_id: "email_test" });
    expect(request.url).toBe("https://api.resend.com/emails");
    expect(request.headers.Authorization).toBe("Bearer re_test");
    expect(request.headers["Idempotency-Key"]).toBe(`permit-alert-${notificationId}`);
    expect(request.body.to).toEqual(["one@example.com"]);
    expect(request.body.reply_to).toBe("support@example.com");
    expect(request.body.subject).toBe("Permit open: Mt. Whitney Day Use, Jul 20, 2026 (2 spots)");
    expect(request.body.text).toContain("Your party: 1.");
    expect(request.body.text).not.toContain("TrailGenic");
    expect(request.body.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(request.body.headers["List-Unsubscribe"]).toMatch(/^<https:\/\/mysummitcharms\.com\/api\/permit-alerts\?p=trackers\/unsubscribe&u=/);

    const duplicate = await deliverNotification(deliveryEnv, notificationId, {
      fetchImpl: async () => { throw new Error("must not send twice"); }
    });
    expect(duplicate).toEqual({ status: "skipped" });
    expect(sends).toBe(1);
  });

  it("treats trackers with only expired dates as healthy idle and pauses them", async () => {
    const created = await createTracker(
      serviceEnv,
      trackerInput(1),
      new Date("2026-07-19T12:00:00Z"),
      { status: "active" }
    );
    const now = new Date("2026-07-21T12:00:00Z");

    expect(await activePermitIds(serviceEnv, now)).toEqual([]);
    expect(await healthSnapshot(serviceEnv, now)).toMatchObject({
      status: "healthy",
      poller_status: "idle",
      email_status: "not_configured",
      active_trackers: 0
    });
    expect(await pauseExpiredTrackers(serviceEnv, now)).toBe(1);
    expect((await getTrackerByToken(serviceEnv, created.manage_token)).status).toBe("paused");
  });

  it("cancels, without retrying, an alert Resend rejects as a bad address", async () => {
    await createTracker(serviceEnv, trackerInput(1), new Date("2026-07-19T12:00:00Z"), { status: "active" });
    await pollPermit(serviceEnv, "rec_gov_445860_day_use", {
      now: new Date("2026-07-19T12:05:00Z"),
      fetchImpl: inyoFetch(2)
    });
    const notificationId = queued[0].notification_id;
    const env422 = { ...serviceEnv, RESEND_API_KEY: "re_test", ALERT_FROM_EMAIL: "a@example.com" };
    const result = await deliverNotification(env422, notificationId, {
      fetchImpl: async () => new Response(JSON.stringify({ message: "Invalid `to` field." }), { status: 422 })
    });
    expect(result).toEqual({ status: "cancelled", reason: "invalid_recipient" });
    expect(await env.DB.prepare("SELECT status FROM notifications WHERE id = ?").bind(notificationId).first())
      .toMatchObject({ status: "cancelled" });
  });

  it("retries an alert when Resend is rate-limited", async () => {
    await createTracker(serviceEnv, trackerInput(1), new Date("2026-07-19T12:00:00Z"), { status: "active" });
    await pollPermit(serviceEnv, "rec_gov_445860_day_use", {
      now: new Date("2026-07-19T12:05:00Z"),
      fetchImpl: inyoFetch(2)
    });
    const notificationId = queued[0].notification_id;
    const env429 = { ...serviceEnv, RESEND_API_KEY: "re_test", ALERT_FROM_EMAIL: "a@example.com" };
    await expect(deliverNotification(env429, notificationId, {
      fetchImpl: async () => new Response(JSON.stringify({ message: "Too many requests" }), { status: 429 })
    })).rejects.toMatchObject({ code: "resend_429" });
    expect(await env.DB.prepare("SELECT status FROM notifications WHERE id = ?").bind(notificationId).first())
      .toMatchObject({ status: "retry" });
  });

  it("one-click unsubscribe stops every tracker for that address", async () => {
    const first = await createTracker(serviceEnv, trackerInput(1), new Date("2026-07-19T12:00:00Z"), { status: "active" });
    const second = await createTracker(serviceEnv, { ...trackerInput(1), permit_id: "rec_gov_234652_daily" }, new Date("2026-07-19T12:00:00Z"), { status: "active" });
    const other = await createTracker(serviceEnv, trackerInput(2), new Date("2026-07-19T12:00:00Z"), { status: "active" });
    const row = await env.DB.prepare("SELECT unsubscribe_token FROM trackers WHERE id = ?").bind(first.id).first();
    expect(await unsubscribeByToken(serviceEnv, row.unsubscribe_token)).toBe(true);
    expect((await getTrackerByToken(serviceEnv, first.manage_token)).status).toBe("cancelled");
    expect((await getTrackerByToken(serviceEnv, second.manage_token)).status).toBe("cancelled");
    expect((await getTrackerByToken(serviceEnv, other.manage_token)).status).toBe("active");
    expect(await unsubscribeByToken(serviceEnv, "not-a-real-unsubscribe-token")).toBe(false);
  });

  it("never alerts an old text-message tracker that has no email", async () => {
    const created = await createTracker(serviceEnv, trackerInput(1), new Date("2026-07-19T12:00:00Z"), { status: "active" });
    await env.DB.prepare("UPDATE trackers SET email = NULL WHERE id = ?").bind(created.id).run();
    await pollPermit(serviceEnv, "rec_gov_445860_day_use", {
      now: new Date("2026-07-19T12:05:00Z"),
      fetchImpl: inyoFetch(2)
    });
    const result = await deliverNotification({ ...serviceEnv, RESEND_API_KEY: "re_test", ALERT_FROM_EMAIL: "a@example.com" },
      queued[0].notification_id, { fetchImpl: async () => { throw new Error("must not send"); } });
    expect(result).toEqual({ status: "cancelled" });
  });

  it("sends one charm follow-up email only to opted-in hikers, and only when switched on", async () => {
    const resend = { RESEND_API_KEY: "re_test", ALERT_FROM_EMAIL: "a@example.com" };
    await createTracker(serviceEnv, { ...trackerInput(1), charm_offer_consent: true }, new Date("2026-07-10T12:00:00Z"), { status: "active" });
    await createTracker(serviceEnv, { ...trackerInput(2), charm_offer_consent: false }, new Date("2026-07-10T12:00:00Z"), { status: "active" });
    const now = new Date("2026-07-23T17:01:00Z");
    const sentTo = [];
    const fetchImpl = async (_url, init) => {
      sentTo.push(...JSON.parse(init.body).to);
      return new Response(JSON.stringify({ id: "email_follow" }), { status: 200 });
    };

    expect(await sendCharmFollowups({ ...serviceEnv, ...resend }, { now, fetchImpl })).toBe(0);
    const on = { ...serviceEnv, ...resend, CHARM_FOLLOWUP_ENABLED: "true" };
    expect(await sendCharmFollowups(on, { now, fetchImpl })).toBe(1);
    expect(sentTo).toEqual(["one@example.com"]);
    expect(await sendCharmFollowups(on, { now, fetchImpl })).toBe(0);
  });
});

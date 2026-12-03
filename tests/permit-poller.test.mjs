import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  buildAvailabilityUrl,
  parseDivisionMonthAvailability,
  parseInyoAvailability,
  SourceResponseError
} from "../workers/permit-poller/adapters.js";
import { getPermitProduct, publicPermitCatalog } from "../workers/permit-poller/catalog.js";
import {
  alertEmail,
  confirmationEmail,
  confirmUrl,
  crossesPartyThreshold,
  hashToken,
  maskEmail,
  normalizeEmail,
  unsubscribeUrl,
  validateTrackerInput
} from "../workers/permit-poller/service.js";
import { handleHttp } from "../workers/permit-poller/worker.js";

const fixture = async (name) => JSON.parse(await readFile(
  new URL(`./fixtures/permit-poller/${name}`, import.meta.url), "utf8"
));

test("Whitney parser keeps Day Use and Overnight inventory separate", async () => {
  const payload = await fixture("inyo-availability.json");
  const dates = ["2026-07-20", "2026-07-21", "2026-07-22"];
  const dayUse = parseInyoAvailability(payload, getPermitProduct("rec_gov_445860_day_use"), dates);
  const overnight = parseInyoAvailability(payload, getPermitProduct("rec_gov_445860_overnight"), dates);
  assert.deepEqual(dayUse, [
    { date: "2026-07-20", remaining: 5 },
    { date: "2026-07-21", remaining: 1 }
  ]);
  assert.deepEqual(overnight, [
    { date: "2026-07-20", remaining: 2 },
    { date: "2026-07-21", remaining: 0 }
  ]);
});

test("missing Inyo dates remain unknown rather than becoming false zeroes", async () => {
  const payload = await fixture("inyo-availability.json");
  const records = parseInyoAvailability(
    payload,
    getPermitProduct("rec_gov_445860_day_use"),
    ["2026-08-01"]
  );
  assert.deepEqual(records, []);
});

test("Lost Coast parser reads the verified King Range division", () => {
  const records = parseInyoAvailability({
    payload: {
      "2026-09-10": {
        "445864001": {
          quota_usage_by_member_daily: { total: 57, remaining: 3 },
          is_walkup: false
        }
      }
    }
  }, getPermitProduct("rec_gov_445864_overnight"), ["2026-09-10"]);
  assert.deepEqual(records, [{ date: "2026-09-10", remaining: 3 }]);
});

test("Half Dome parser reads only the Daily division", async () => {
  const payload = await fixture("division-availability.json");
  const records = parseDivisionMonthAvailability(
    payload,
    getPermitProduct("rec_gov_234652_daily"),
    ["2026-07-20", "2026-07-21", "2026-07-22"]
  );
  assert.deepEqual(records, [
    { date: "2026-07-20", remaining: 3 },
    { date: "2026-07-21", remaining: 0 }
  ]);
});

test("adapter rejects schema drift instead of erasing the last known snapshot", () => {
  assert.throws(
    () => parseDivisionMonthAvailability(
      { payload: { availability: {} } },
      getPermitProduct("rec_gov_234652_daily"),
      ["2026-07-20"]
    ),
    (error) => error instanceof SourceResponseError && error.code === "division_missing"
  );
});

test("party thresholds trigger only when inventory becomes sufficient", () => {
  assert.equal(crossesPartyThreshold(0, 3, 1), true);
  assert.equal(crossesPartyThreshold(0, 3, 3), true);
  assert.equal(crossesPartyThreshold(0, 3, 4), false);
  assert.equal(crossesPartyThreshold(2, 3, 2), false);
  assert.equal(crossesPartyThreshold(3, 3, 3), false);
  assert.equal(crossesPartyThreshold(null, 3, 1), false);
});

test("tracker validation normalizes dates and enforces consent and product limits", () => {
  const now = new Date("2026-07-19T12:00:00.000Z");
  const valid = validateTrackerInput({
    email: " Hiker@Example.com ",
    permit_id: "rec_gov_445860_day_use",
    party_size: 2,
    dates: ["2026-07-21", "2026-07-20", "2026-07-21"],
    consent: true
  }, now);
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.value.dates, ["2026-07-20", "2026-07-21"]);
  assert.equal(valid.value.email, "hiker@example.com");
  assert.equal(validateTrackerInput({ ...valid.value, consent: true, email: "not-an-email" }, now).ok, false);
  assert.equal(validateTrackerInput({ ...valid.value, consent: true, email: undefined, phone: "+19515550123" }, now).ok, false);

  assert.equal(validateTrackerInput({ ...valid.value, consent: false }, now).ok, false);
  assert.equal(validateTrackerInput({ ...valid.value, consent: true, party_size: 16 }, now).ok, false);
  assert.equal(validateTrackerInput({ ...valid.value, consent: true, dates: ["2026-07-18"] }, now).ok, false);
  assert.equal(validateTrackerInput({
    ...valid.value,
    permit_id: "rec_gov_445864_overnight",
    party_size: 4,
    consent: true
  }, now).ok, false);
});

test("catalog exposes only verified cancellation-inventory products", () => {
  assert.deepEqual(publicPermitCatalog().map((product) => product.id), [
    "rec_gov_445860_day_use",
    "rec_gov_445860_overnight",
    "rec_gov_234652_daily",
    "rec_gov_445864_overnight",
    "rec_gov_4675309_climbing",
    "rec_gov_233273_core",
    "rec_gov_445859_happy_isles_lyv"
  ]);
  assert.match(
    publicPermitCatalog().find((product) => product.id === "rec_gov_445864_overnight").safety_notice,
    /Check tides/
  );
});

test("adapter URLs use the correct Recreation.gov API family", () => {
  assert.match(
    buildAvailabilityUrl(getPermitProduct("rec_gov_445860_overnight"), "2026-07-01"),
    /permitinyo\/445860\/availabilityv2\?start_date=2026-07-01&end_date=2026-07-31/
  );
  assert.match(
    buildAvailabilityUrl(getPermitProduct("rec_gov_234652_daily"), "2026-07-01"),
    /api\/permits\/234652\/availability\/month/
  );
  assert.match(
    buildAvailabilityUrl(getPermitProduct("rec_gov_445864_overnight"), "2026-09-01"),
    /permitinyo\/445864\/availabilityv2\?start_date=2026-09-01&end_date=2026-09-30/
  );
});

test("management tokens hash deterministically and email responses stay masked", async () => {
  assert.equal(await hashToken("token-a"), await hashToken("token-a"));
  assert.notEqual(await hashToken("token-a"), await hashToken("token-b"));
  assert.equal(maskEmail("hiker@example.com"), "h***@example.com");
  assert.equal(maskEmail(""), "redacted");
});

test("email addresses are trimmed, lower-cased and checked", () => {
  assert.equal(normalizeEmail("  Mike@Example.COM "), "mike@example.com");
  assert.equal(normalizeEmail("a@b"), null);
  assert.equal(normalizeEmail("two@@example.com"), null);
  assert.equal(normalizeEmail("name <x@example.com>"), null);
  assert.equal(normalizeEmail(42), null);
});

test("alert email leads with the permit, date and spots, and always has a way out", () => {
  const unsubscribe = unsubscribeUrl({}, "u-token-1234567890abcdef");
  const email = alertEmail({
    product: getPermitProduct("rec_gov_445864_overnight"),
    date: "2026-09-10", partySize: 2, remaining: 3, unsubscribe
  });
  assert.equal(email.subject, "Permit open: King Range Wilderness (Lost Coast), Sep 10, 2026 (3 spots)");
  assert.match(email.text, /Book fast on Recreation\.gov.*https:\/\/www\.recreation\.gov\/permits\/445864/);
  assert.match(email.text, /Check tides/);
  assert.match(email.text, /Stop these alerts: https:\/\/mysummitcharms\.com\/api\/permit-alerts\?p=trackers\/unsubscribe&u=/);
  assert.match(email.html, /Stop these alerts/);
  assert.doesNotMatch(email.text + email.html, /TrailGenic|STOP to opt out/);
});

test("confirmation email carries the confirm link and names the permit and dates", () => {
  const confirm = confirmUrl({ PUBLIC_API_BASE: "https://example.test/api/" }, "c-token");
  assert.equal(confirm, "https://example.test/api?p=trackers/confirm&token=c-token");
  const email = confirmationEmail({
    product: getPermitProduct("rec_gov_234652_daily"), dates: ["2026-07-20", "2026-07-21"], partySize: 2, confirm
  });
  assert.equal(email.subject, "Confirm your Half Dome Daily Permit permit alerts");
  assert.match(email.text, /Jul 20, 2026, Jul 21, 2026/);
  assert.match(email.html, /href="https:\/\/example\.test\/api\?p=trackers\/confirm&amp;token=c-token"/);
});

test("email links show a button on GET and never change anything without a POST", async () => {
  const env = { ALLOWED_ORIGINS: "https://mysummitcharms.com" };
  const confirm = await handleHttp(new Request("https://alerts.trailgenic.com/trackers/confirm?token=abc"), env);
  assert.equal(confirm.status, 200);
  assert.match(await confirm.text(), /<form method="post">/);
  const unsubscribe = await handleHttp(new Request("https://alerts.trailgenic.com/trackers/unsubscribe?u=abc"), env);
  assert.equal(unsubscribe.status, 200);
  assert.equal(unsubscribe.headers.get("X-Robots-Tag"), "noindex");
  const missing = await handleHttp(new Request("https://alerts.trailgenic.com/trackers/confirm"), env);
  assert.equal(missing.status, 400);
  const viaQuery = await handleHttp(new Request("https://alerts.trailgenic.com/?p=trackers/confirm&token=abc"), env);
  assert.equal(viaQuery.status, 200);
  assert.match(await viaQuery.text(), /Confirm my alerts/);
  const root = await handleHttp(new Request("https://alerts.trailgenic.com/"), env);
  assert.equal(root.status, 301);
});

test("HTTP catalog is no-store and rejects unapproved browser origins", async () => {
  const env = { ALLOWED_ORIGINS: "https://mysummitcharms.com" };
  const ok = await handleHttp(new Request("https://alerts.trailgenic.com/permits", {
    headers: { Origin: "https://mysummitcharms.com" }
  }), env);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("Cache-Control"), "no-store");
  assert.equal(ok.headers.get("Access-Control-Allow-Origin"), "https://mysummitcharms.com");

  const bad = await handleHttp(new Request("https://alerts.trailgenic.com/permits", {
    headers: { Origin: "https://evil.example" }
  }), env);
  assert.equal(bad.status, 403);
});

test("old Worker pages redirect to the Summit Charms permit alert pages", async () => {
  const env = { ALLOWED_ORIGINS: "https://mysummitcharms.com" };
  const expected = {
    "/": "https://mysummitcharms.com/permit-alerts/",
    "/privacy": "https://mysummitcharms.com/permit-alerts/privacy/",
    "/terms": "https://mysummitcharms.com/permit-alerts/terms/",
    "/help": "https://mysummitcharms.com/permit-alerts/help/"
  };
  for (const [path, location] of Object.entries(expected)) {
    const response = await handleHttp(new Request(`https://alerts.trailgenic.com${path}`), env);
    assert.equal(response.status, 301);
    assert.equal(response.headers.get("Location"), location);
  }
});

test("sign-ups stay closed until the off-season switch is turned on", async () => {
  const response = await handleHttp(new Request("https://alerts.trailgenic.com/trackers", {
    method: "POST",
    headers: { Origin: "https://mysummitcharms.com", "Content-Type": "application/json" },
    body: JSON.stringify({ email: "hiker@example.com" })
  }), { ALLOWED_ORIGINS: "https://mysummitcharms.com", SIGNUPS_OPEN: "false" });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).closed, true);
});

test("Mt. St. Helens reads per-climber remaining from division 999", () => {
  const records = parseDivisionMonthAvailability({
    payload: { availability: { "999": { date_availability: {
      "2026-07-04T00:00:00Z": { total: 110, remaining: 0 },
      "2026-07-05T00:00:00Z": { total: 110, remaining: 4 }
    } } } }
  }, getPermitProduct("rec_gov_4675309_climbing"), ["2026-07-04", "2026-07-05", "2026-07-06"]);
  assert.deepEqual(records, [
    { date: "2026-07-04", remaining: 0 },
    { date: "2026-07-05", remaining: 4 }
  ]);
});

test("Enchantments Core needs both a group permit and room for the party", () => {
  const day = (n) => `2026-09-0${n}T00:00:00Z`;
  const records = parseDivisionMonthAvailability({
    payload: { availability: { "30": {
      date_availability: { [day(1)]: { total: 16, remaining: 0 }, [day(2)]: { total: 16, remaining: 12 }, [day(3)]: { total: 16, remaining: 12 } },
      quota_type_maps: {
        QuotaUsageByMember: { [day(1)]: { total: 16, remaining: 0 }, [day(2)]: { total: 16, remaining: 3 }, [day(3)]: { total: 16, remaining: 16 } },
        ConstantQuotaUsageByStartDate: { [day(1)]: { total: 16, remaining: 10 }, [day(2)]: { total: 16, remaining: 12 }, [day(3)]: { total: 16, remaining: 12 } }
      }
    } } }
  }, getPermitProduct("rec_gov_233273_core"), ["2026-09-01", "2026-09-02", "2026-09-03"]);
  assert.deepEqual(records, [
    { date: "2026-09-01", remaining: 0 },
    { date: "2026-09-02", remaining: 3 },
    { date: "2026-09-03", remaining: 8 }
  ]);
});

test("Yosemite Half Dome overnight reads the Happy Isles to Little Yosemite Valley entry point", () => {
  const product = getPermitProduct("rec_gov_445859_happy_isles_lyv");
  assert.match(buildAvailabilityUrl(product, "2026-07-01"), /permitinyo\/445859\/availabilityv2\?start_date=2026-07-01&end_date=2026-07-31/);
  const records = parseInyoAvailability({ payload: { "2026-07-11": {
    "44585917": { quota_usage_by_member_daily: { total: 25, remaining: 2 } },
    "44585918": { quota_usage_by_member_daily: { total: 15, remaining: 9 } }
  } } }, product, ["2026-07-11"]);
  assert.deepEqual(records, [{ date: "2026-07-11", remaining: 2 }]);
});

test("emails say Summit Charms and requests identify us honestly", async () => {
  const { SOURCE_UA } = await import("../workers/permit-poller/adapters.js");
  assert.match(SOURCE_UA, /^SummitCharmsPermitAlerts\//);
  assert.doesNotMatch(SOURCE_UA, /Mozilla|Chrome/);
  const { charmFollowupEmail } = await import("../workers/permit-poller/service.js");
  const email = charmFollowupEmail(getPermitProduct("rec_gov_445860_day_use"), {
    unsubscribe: "https://example.test/u", postalAddress: "PO Box 1, Anytown, CA"
  });
  assert.equal(email.subject, "How was Mt. Whitney?");
  assert.match(email.text, /^Summit Charms: hope your Mt\. Whitney trip/);
  assert.match(email.text, /PO Box 1, Anytown, CA\. Stop these emails: https:\/\/example\.test\/u$/);
  assert.doesNotMatch(email.text, /TrailGenic/);
});

test("charm follow-up consent is optional and separate from alert consent", () => {
  const now = new Date("2026-07-19T12:00:00.000Z");
  const base = { email: "hiker@example.com", permit_id: "rec_gov_445860_day_use", party_size: 2, dates: ["2026-07-21"], consent: true };
  assert.equal(validateTrackerInput(base, now).value.charm_offer_consent, false);
  assert.equal(validateTrackerInput({ ...base, charm_offer_consent: true }, now).value.charm_offer_consent, true);
  assert.equal(validateTrackerInput({ ...base, consent: false, charm_offer_consent: true }, now).ok, false);
});

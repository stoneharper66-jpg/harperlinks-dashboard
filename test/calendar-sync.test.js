const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-gcalsync-"));
process.env.GOOGLE_CLIENT_ID = "test.apps.googleusercontent.com";
process.env.GOOGLE_CLIENT_SECRET = "test-secret";
process.env.GOOGLE_REDIRECT_URI = "https://app.example/api/gcal/callback";

const tenant = require("../src/tenant");
const store = require("../src/store");
const gcal = require("../src/gcal");
const ledger = require("../src/credits/ledger");
const employees = require("../src/employees");
const sync = require("../src/calendar-sync");
const { makeHandlers } = require("../src/tools");

// A pretend Google: a token endpoint, and one calendar of events.
const google = { events: [], refreshes: 0, calls: [] };
global.fetch = async (url, opts = {}) => {
  const u = new URL(url);
  const method = opts.method || "GET";
  google.calls.push(method + " " + u.pathname);
  const reply = (status, body) => ({ ok: status < 300, status,
    json: async () => body, text: async () => JSON.stringify(body) });
  if (u.host === "oauth2.googleapis.com") {
    google.refreshes++;
    return reply(200, { access_token: "fresh-" + google.refreshes, expires_in: 3599 });
  }
  const auth = (opts.headers || {}).Authorization || "";
  if (!/^Bearer fresh-/.test(auth)) return reply(401, { error: { message: "Invalid Credentials" } });
  const m = u.pathname.match(/\/calendars\/primary\/events(?:\/(.+))?$/);
  if (m && method === "GET") {
    const min = new Date(u.searchParams.get("timeMin")), max = new Date(u.searchParams.get("timeMax"));
    const items = google.events.filter((e) => new Date(e.start.dateTime) < max && new Date(e.end.dateTime) > min);
    return reply(200, { items });
  }
  if (m && method === "POST") {
    const b = JSON.parse(opts.body);
    const ev = { id: "ev" + (google.events.length + 1), summary: b.summary, start: b.start, end: b.end };
    google.events.push(ev);
    return reply(200, ev);
  }
  if (m && method === "PATCH") {
    const ev = google.events.find((e) => e.id === decodeURIComponent(m[1]));
    Object.assign(ev, { start: JSON.parse(opts.body).start, end: JSON.parse(opts.body).end });
    return reply(200, ev);
  }
  if (m && method === "DELETE") {
    google.events = google.events.filter((e) => e.id !== decodeURIComponent(m[1]));
    return reply(204, null);
  }
  return reply(404, { error: { message: "not mocked: " + u.pathname } });
};

const ACCT = "plumber";
const inDays = (d, hourUTC) => { const t = new Date(Date.now() + d * 864e5); t.setUTCHours(hourUTC, 0, 0, 0); return t; };

function connect() {
  tenant.run(ACCT, () => {
    // Saved two hours ago with a one-hour token: it has expired.
    store.saveCol("gcal-auth", {
      token: { access_token: "stale", refresh_token: "refresh-1", expires_in: 3599 },
      savedAt: new Date(Date.now() - 2 * 3600e3).toISOString(),
    });
    ledger.grantBonus({ credits: 500, reason: "test", key: "test:" + ACCT });
    employees.updateEmployee("receptionist", { enabled: true, mode: "autonomous" });
  });
}

test("an expired Google token is refreshed and the refresh token kept", async () => {
  connect();
  await tenant.run(ACCT, async () => {
    const t = await gcal.accessToken();
    assert.equal(t, "fresh-1");
    const saved = gcal.getToken();
    assert.equal(saved.access_token, "fresh-1");
    assert.equal(saved.refresh_token, "refresh-1", "Google doesn't resend it, so it must be kept");
    // still valid now, so no second refresh
    assert.equal(await gcal.accessToken(), "fresh-1");
    assert.equal(google.refreshes, 1);
  });
});

test("Harper won't book over something busy in Google Calendar", async () => {
  const start = inDays(3, 2), end = new Date(start.getTime() + 3600e3);
  google.events.push({ id: "dentist", summary: "Dentist", start: { dateTime: start.toISOString() }, end: { dateTime: end.toISOString() } });
  await tenant.run(ACCT, async () => {
    const h = makeHandlers(new Date(), "receptionist");
    const out = await h.book_appointment({ customer_name: "Jane", service: "Inspection", when: start.toISOString() });
    assert.equal(out.ok, false);
    assert.match(out.content, /busy in the owner's Google Calendar/);
    assert.doesNotMatch(out.content, /Dentist/, "the owner's private event title isn't repeated");
    assert.equal(store.getCol("appointments").length, 0);
  });
});

test("a booking lands in Google, moves with it, and is removed when cancelled", async () => {
  const when = inDays(4, 1);
  await tenant.run(ACCT, async () => {
    const h = makeHandlers(new Date(), "receptionist");
    const out = await h.book_appointment({ customer_name: "Tom", service: "Hot water", when: when.toISOString() });
    assert.equal(out.ok, true, out.content);
    assert.match(out.content, /Google Calendar/);
    const appt = store.getCol("appointments")[0];
    assert.ok(appt.gcalEventId, "the Google event id is kept on the booking");
    const ev = google.events.find((e) => e.id === appt.gcalEventId);
    assert.equal(ev.summary, "Hot water — Tom");

    // moving it moves the Google event; its own event isn't a clash
    const later = new Date(when.getTime() + 30 * 60e3).toISOString();
    assert.equal(await sync.clash(later, 60, appt.gcalEventId), null);
    appt.startsAt = later;
    assert.equal(await sync.update(appt), true);
    assert.equal(new Date(ev.start.dateTime).toISOString(), later);

    appt.status = "cancelled";
    assert.equal(await sync.update(appt), true);
    assert.equal(google.events.find((e) => e.id === appt.gcalEventId), undefined);
  });
});

test("a broken Google connection never stops a booking", async () => {
  await tenant.run("revoked", async () => {
    store.saveCol("gcal-auth", { token: { access_token: "stale", expires_in: 3599 }, savedAt: new Date(0).toISOString() });
    ledger.grantBonus({ credits: 500, reason: "test", key: "test:revoked" });
    const h = makeHandlers(new Date(), "receptionist");
    const out = await h.book_appointment({ customer_name: "Ann", service: "Leak", when: inDays(5, 3).toISOString() });
    assert.equal(out.ok, true, out.content);
    assert.doesNotMatch(out.content, /Google Calendar/, "it doesn't claim a sync that failed");
    const log = store.getActivity().map((a) => a.message || a.text).join("\n");
    assert.match(log, /Couldn't add Ann's booking to Google Calendar/);
  });
});

test("no calendar connected: bookings work exactly as before", async () => {
  await tenant.run("nocal", async () => {
    ledger.grantBonus({ credits: 500, reason: "test", key: "test:nocal" });
    const before = google.calls.length;
    const h = makeHandlers(new Date(), "receptionist");
    const out = await h.book_appointment({ customer_name: "Bo", service: "Drain", when: inDays(6, 2).toISOString() });
    assert.equal(out.ok, true, out.content);
    assert.equal(google.calls.length, before, "Google isn't contacted at all");
  });
});

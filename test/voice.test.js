const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-voice-"));
delete process.env.ANTHROPIC_API_KEY;

const store = require("../src/store");
const tenant = require("../src/tenant");
const voice = require("../src/voice");
const auth = require("../src/auth");
// The receptionist comes with Professional and up (catalog RULES).
const acmeOwner = auth.createUser({ email: "owner@acme.test", name: "Acme", password: "acme-pass-123", role: "customer", accountId: "acme" });
auth.setPlan(acmeOwner.id, { plan: "professional" });

test("a Starter account never reaches the receptionist; callers are put through", () => {
  const o = auth.createUser({ email: "owner@small.test", name: "Small", password: "small-pass-123", role: "customer", accountId: "smallco" });
  auth.setPlan(o.id, { plan: "starter" });
  voice.setLine("smallco", { number: "+61 8 6000 0099", forwardTo: "+61 400 000 099" });
  const x = voice.incomingTwiml({ base: "https://app.example", to: "+61860000099", callSid: "CA5" });
  assert.doesNotMatch(x, /ConversationRelay/);
  assert.match(x, /<Dial/);
});

test("Twilio's published signature example validates", () => {
  process.env.TWILIO_AUTH_TOKEN = "12345";
  const params = { CallSid: "CA1234567890ABCDE", Caller: "+12349013030", Digits: "1234", From: "+12349013030", To: "+18005551212" };
  assert.ok(voice.validSignature("https://mycompany.com/myapp.php?foo=1&bar=2", params, "0/KCTR6DLpKmkAf8muzZqo1nDgQ="));
  assert.ok(!voice.validSignature("https://mycompany.com/myapp.php?foo=1&bar=2", params, "wrong="));
  assert.ok(!voice.validSignature("https://mycompany.com/myapp.php?foo=1&bar=2", params, ""));
});

test("an unknown number gets a polite message, not the receptionist", () => {
  const x = voice.incomingTwiml({ base: "https://app.example", to: "+61800000000", callSid: "CA1" });
  assert.match(x, /isn't set up/);
  assert.doesNotMatch(x, /ConversationRelay/);
});

test("a known number connects to the relay with a key for that call", () => {
  voice.setLine("acme", { number: "+61 8 6000 0001", forwardTo: "+61 400 000 000" });
  const x = voice.incomingTwiml({ base: "https://app.example", to: "+61860000001", callSid: "CA9" });
  assert.match(x, /<ConversationRelay url="wss:\/\/app\.example\/api\/voice\/relay\?a=acme&amp;c=CA9&amp;k=[0-9a-f]{32}"/);
  assert.match(x, /language="en-AU"/);
  assert.notEqual(voice.relayKey("acme", "CA9"), voice.relayKey("other", "CA9"));
});

test("a number can't be claimed by two accounts", () => {
  assert.throws(() => voice.setLine("rival", { number: "+61860000001" }), /another account/);
});

test("transfer dials the owner; anything else hangs up", () => {
  assert.match(voice.afterTwiml({ to: "+61860000001", handoffData: '{"action":"transfer"}' }), /<Dial[^>]*>\+61400000000<\/Dial>/);
  assert.match(voice.afterTwiml({ to: "+61860000001", handoffData: '{"action":"hangup"}' }), /<Hangup\/>/);
});

test("the phone toolkit can't read customers or cancel bookings", () => {
  const names = voice.TOOLS.map((t) => t.name);
  for (const bad of ["list_leads", "list_appointments", "cancel_appointment", "update_lead", "update_post", "edit_website"]) assert.ok(!names.includes(bad), bad);
});

test("availability shows busy times but never who is booked", async () => {
  await tenant.run("acme", async () => {
    const t = new Date(); t.setDate(t.getDate() + 1); t.setHours(10, 0, 0, 0);
    store.saveCol("appointments", [{ id: "appt_1", customer_name: "Secret Sally", service: "Haircut", startsAt: t.toISOString(), durationMinutes: 60, status: "booked" }]);
    const out = await voice.runTool({ accountId: "acme", from: "+61411111111" }, "check_availability", { day: "tomorrow" });
    assert.match(out, /busy/);
    assert.doesNotMatch(out, /Sally|Haircut/);
    const clash = await voice.runTool({ accountId: "acme", from: "+61411111111" }, "book_appointment", { customer_name: "Bob", service: "Cut", when: "tomorrow 10am" });
    assert.match(clash, /taken/);
    assert.doesNotMatch(clash, /Sally/);
  });
});

test("a message becomes a lead and a call-back task", async () => {
  await tenant.run("acme", async () => {
    const call = { accountId: "acme", from: "+61422222222" };
    await voice.runTool(call, "take_message", { name: "Dana", message: "Leaking tap, can someone call?", urgent: true });
    assert.ok(store.getCol("leads", []).some((l) => l.name === "Dana" && l.source === "phone call"));
    assert.ok(store.getCol("tasks", []).some((t) => /URGENT: Call back Dana on \+61422222222/.test(t.what || t.title || t.text || JSON.stringify(t))));
    assert.equal(call.message.urgent, true);
  });
});

test("no booking under a made-up name", async () => {
  await tenant.run("acme", async () => {
    const out = await voice.runTool({ accountId: "acme", from: "+61411111111" }, "book_appointment", { customer_name: "Unknown", service: "Cut", when: "tomorrow 3pm" });
    assert.match(out, /ask for their name/);
    assert.ok(!store.getCol("appointments", []).some((a) => a.customer_name === "Unknown"));
  });
});

test("every call starts by saying it's an AI and the call is recorded", () => {
  const v = require("../src/voice");
  assert.match(v.withNotice("", "Ace Plumbing"), /Ace Plumbing.*AI assistant.*recorded/);
  assert.match(v.withNotice("G'day, Ace Plumbing here.", "Ace"), /^Just so you know, I'm an AI assistant.*recorded.*G'day/);
  const own = "Hi, you're through to Bob's AI assistant. This call is recorded.";
  assert.strictEqual(v.withNotice(own, "Bob"), own);
});

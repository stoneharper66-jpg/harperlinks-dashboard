#!/usr/bin/env node
/* Fill the LOCAL demo account with random but believable data (Dec 12).

     HARPERLINKS_DATA_DIR=~/harperlinks-local-data node scripts/seed-demo.js

   Sign in on localhost with:  demo@test.local  /  demo-pass-2026
   (a local test account only — it is never created on the live server, and
   the script refuses to run on Railway).

   Run it again any time for fresh data; it replaces the demo account's
   customers, bookings, posts and activity. Remove: delete accounts/demo and
   the demo user, this file, and src/demo.js. */
if (process.env.RAILWAY_ENVIRONMENT) { console.error("Not on the live server."); process.exit(1); }
const path = require("path");
const R = path.join(__dirname, "..", "src") + "/";
const tenant = require(R + "tenant");
const store = require(R + "store");
const auth = require(R + "auth");
const { rng } = require(R + "demo");

const EMAIL = "demo@test.local", PASSWORD = "demo-pass-2026", ACCT = "demo";
const r = rng(20261212);
const pick = (a) => a[Math.floor(r() * a.length)];
const iso = (ms) => new Date(ms).toISOString();
const DAY = 86400e3, now = Date.now();

let user = auth.getUsers ? auth.getUsers().find((u) => u.email === EMAIL) : null;
if (!user) {
  try { user = auth.createUser({ email: EMAIL, name: "Demo Owner", password: PASSWORD, role: "customer", accountId: ACCT }); }
  catch (e) { console.log("user:", e.message); }
}
if (user && auth.setPlan) auth.setPlan(user.id, { plan: "business" });

tenant.run(ACCT, () => {
  // business profile, so names and greetings read right
  try {
    const fs = require("fs");
    const dir = path.join(store.ACCOUNTS_DIR, ACCT);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "business-profile.json"), JSON.stringify({
      name: "Harbour Street Cafe", type: "Cafe", suburb: "South Perth", phone: "08 9000 0000",
      about: "A neighbourhood cafe: breakfast, lunch and good coffee, seven days.", demo: true,
    }, null, 2));
    fs.writeFileSync(path.join(dir, "onboarding.json"), JSON.stringify({ completedAt: iso(now - 20 * DAY), step: 5 }, null, 2));
  } catch (e) { console.log("profile:", e.message); }

  // customers
  const first = ["Olivia", "Jack", "Mia", "Noah", "Ava", "Leo", "Isla", "Lucas", "Grace", "Henry", "Chloe", "Oscar", "Zoe", "Ethan", "Ruby", "Max", "Lily", "Archie", "Sophie", "Liam"];
  const last = ["Nguyen", "Smith", "Patel", "Brown", "Wilson", "Taylor", "Chen", "Martin", "Kelly", "Walker"];
  const sources = ["website chat", "instagram", "phone", "facebook", "referral", "google", "walk-in"];
  const interests = ["Catering for 20", "Birthday booking", "Coffee subscription", "Office lunches", "Private function", "Gift cards", "Wholesale beans"];
  const statuses = ["new", "new", "contacted", "contacted", "qualified", "proposal", "won", "won", "lost"];
  const leads = [];
  for (let i = 0; i < 28; i++) {
    const fn = pick(first), ln = pick(last), created = now - Math.floor(r() * 60) * DAY - Math.floor(r() * DAY);
    const status = pick(statuses);
    leads.push({
      id: "lead_demo_" + i, name: fn + " " + ln, phone: "04" + String(10000000 + Math.floor(r() * 89999999)),
      email: (fn + "." + ln + "@example.com").toLowerCase(), interest: pick(interests), source: pick(sources),
      status, score: 30 + Math.floor(r() * 70), tags: [], notes: [],
      followUps: r() < 0.3 ? [{ id: "fu_demo_" + i, priority: "medium", due: iso(now + Math.floor(r() * 6 - 2) * DAY), note: "Call back about " + pick(interests).toLowerCase(), done: false }] : [],
      company: r() < 0.3 ? pick(["Riverside Dental", "Swan Legal", "Canning Builders", "Kings Park Yoga"]) : "",
      value: r() < 0.6 ? Math.round(80 + r() * 1800) : null, assignedTo: "",
      history: [{ at: iso(created), to: status, by: "you" }], createdAt: iso(created), demo: true,
    });
  }
  store.saveCol("leads", leads);

  // bookings: some past, most in the next fortnight, no clashes
  const services = ["Table for 4", "Birthday breakfast", "Catering pickup", "Coffee tasting", "Private function", "Team lunch"];
  const appts = [];
  for (let d = -10; d <= 16; d++) {
    const n = Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      const start = new Date(now + d * DAY); start.setHours(8 + k * 3 + Math.floor(r() * 2), r() < 0.5 ? 0 : 30, 0, 0);
      appts.push({ id: "appt_demo_" + appts.length, customer_name: pick(first) + " " + pick(last), phone: "04" + String(10000000 + Math.floor(r() * 89999999)),
        service: pick(services), startsAt: start.toISOString(), durationMinutes: pick([30, 45, 60, 90]),
        status: d < 0 ? pick(["done", "done", "no-show"]) : "booked", createdAt: iso(start.getTime() - 5 * DAY), createdBy: r() < 0.4 ? "harper" : "manual", demo: true });
    }
  }
  store.saveCol("appointments", appts);

  // activity
  const acts = [];
  const lines = [["created", "Sage made a video post: \"Weekend breakfast special\""], ["lead", "Riley answered a website chat and added a new customer"],
    ["booking", "Harper booked a table for 4 on Saturday"], ["followup", "Flynn followed up 3 customers"], ["post", "Sage posted to Instagram"], ["summary", "Darcy sent the morning summary"]];
  for (let i = 0; i < 40; i++) { const l = pick(lines); acts.push({ at: iso(now - Math.floor(r() * 30 * DAY)), type: l[0], message: l[1], refId: null }); }
  acts.sort((a, b) => new Date(a.at) - new Date(b.at));
  const fs = require("fs");
  fs.writeFileSync(path.join(store.ACCOUNTS_DIR, ACCT, "activity-log.json"), JSON.stringify(acts, null, 2));

  // credits, so making things works
  try { require(R + "credits/ledger").grantBonus({ credits: 20000, reason: "Demo account credits", key: "demo-seed-" + new Date().toISOString().slice(0, 10) }); }
  catch (e) { console.log("credits:", e.message); }
});
console.log(`Demo account ready. Sign in on localhost: ${EMAIL} (password is in scripts/seed-demo.js).`);

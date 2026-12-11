"use strict";
/* HQ's view of one customer, without logging in as them.

   Everything here is read inside tenant.run(accountId), so it reads that
   customer's own store. Nothing is written except by manage().

   status is the one-word verdict the card is colour-coded by:
     thriving   growing and using the product
     good       active, nothing wrong
     needs-help something is about to hurt them (credits nearly out,
                publishing broken, activity falling off, payment paused)
     unused     signed up and barely touched it
*/

const store = require("./store");
const employees = require("./employees");
const budget = require("./budget");
const ledger = require("./credits/ledger");
const catalog = require("./credits/catalog");

const DAY = 86400e3;

function inRange(iso, from, to) {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  return t >= from && t < to;
}
function pctChange(now, before) {
  if (!before) return now ? 100 : 0;
  return Math.round(((now - before) / before) * 100);
}

const EMP_NAME = { support: "Riley", receptionist: "Harper", sales: "Flynn", social: "Sage", web: "Indi", manager: "Darcy", system: "Background jobs" };

function prettyKind(kind, note) {
  if (kind === "claude.message") {
    if (/website chat|webchat/i.test(note || "")) return "Website chat replies";
    if (/report|summary|insight/i.test(note || "")) return "Reports and summaries";
    return "Team chats";
  }
  const map = {
    "image.generate": "Images", "video.generate": "Videos", "voice.minute": "Voice",
    "sms.send": "Text messages", "email.send": "Emails", "web.search": "Web searches",
  };
  return map[kind] || kind.replace(/[._]/g, " ");
}

/** Full picture for one account. Call inside tenant.run(accountId). */
function forAccount(u, ghlInfo) {
  const now = Date.now();
  const d30 = now - 30 * DAY, d60 = now - 60 * DAY, d14 = now - 14 * DAY, d7 = now - 7 * DAY;
  const plan = catalog.plan(u.plan || catalog.DEFAULT_PLAN);

  const leads = store.getCol("leads") || [];
  const appts = store.getCol("appointments") || [];
  const posts = store.getPosts() || [];
  const activity = store.getActivity() || [];
  let chats = [];
  try { chats = require("./webchat").list(); } catch (e) { chats = []; }

  const count = (arr, field, from, to) => arr.filter((x) => inRange(x[field], from, to)).length;
  const leads30 = count(leads, "createdAt", d30, now), leadsPrev = count(leads, "createdAt", d60, d30);
  const appts30 = count(appts, "createdAt", d30, now), apptsPrev = count(appts, "createdAt", d60, d30);
  const posts30 = posts.filter((p) => p.status === "published" && inRange(p.publishedAt, d30, now)).length;
  const chats30 = count(chats, "startedAt", d30, now);
  const chatsPrev = count(chats, "startedAt", d60, d30);
  const postsPrev = posts.filter((p) => p.status === "published" && inRange(p.publishedAt, d60, d30)).length;
  const won = leads.filter((l) => l.status === "won").length;

  // 30 daily buckets of "things the team did", for the sparkline
  const series = [];
  const daily = [];   // what actually happened each day, for HQ's growth chart
  for (let i = 29; i >= 0; i--) {
    const from = now - (i + 1) * DAY, to = now - i * DAY;
    daily.push({
      day: new Date(to - 1).toISOString().slice(0, 10),
      enquiries: count(leads, "createdAt", from, to),
      bookings: count(appts, "createdAt", from, to),
      posts: posts.filter((p) => p.status === "published" && inRange(p.publishedAt, from, to)).length,
      chats: count(chats, "startedAt", from, to),
      team: activity.filter((a) => inRange(a.at, from, to)).length,
    });
    series.push(activity.filter((a) => inRange(a.at, from, to)).length
      + count(leads, "createdAt", from, to) + count(appts, "createdAt", from, to));
  }
  const act7 = activity.filter((a) => inRange(a.at, d7, now)).length;
  const act14 = activity.filter((a) => inRange(a.at, d14, now)).length;
  const actPrev14 = activity.filter((a) => inRange(a.at, now - 28 * DAY, d14)).length;
  const lastActive = activity.reduce((m, a) => (a.at && a.at > m ? a.at : m), "") || null;

  // money: what they pay us vs what their AI costs us this month
  const bud = budget.status();
  const month = bud.month;
  const costByKind = {};
  (store.getCol("budget-ledger", []) || []).filter((e) => e.month === month).forEach((e) => {
    const k = prettyKind(e.kind, e.note);
    costByKind[k] = Math.round(((costByKind[k] || 0) + e.cost) * 100) / 100;
  });
  // Only money that really arrived: the last Stripe payment, if it was within
  // the last 40 days. A plan set to active by hand is not revenue.
  const paidRecently = u.lastPaidAt && Date.now() - new Date(u.lastPaidAt).getTime() < 40 * 86400000;
  const revenue = paidRecently ? Number(u.lastPaidAUD) || 0 : 0;
  const aiCost = bud.spent;
  const profit = Math.round((revenue - aiCost) * 100) / 100;
  // All time, what HarperLinks has actually made from them:
  //   everything they've paid  - Stripe's fee on each payment  - every cent of AI
  const r2 = (n) => Math.round(n * 100) / 100;
  const pays = u.payments || (u.lastPaidAt ? [{ aud: Number(u.lastPaidAUD) || 0 }] : []);
  const paidTotal = r2(pays.reduce((t, p) => t + (Number(p.aud) || 0), 0));
  // Stripe Australia standard card pricing: 1.75% + A$0.30 a payment (an estimate;
  // international cards cost more).
  const stripeFees = r2(pays.reduce((t, p) => t + ((Number(p.aud) || 0) > 0 ? (Number(p.aud) || 0) * 0.0175 + 0.3 : 0), 0));
  const aiCostTotal = r2(budget.lifetime().total);
  const lifetime = { paid: paidTotal, payments: pays.length, stripeFees, aiCost: aiCostTotal, profit: r2(paidTotal - stripeFees - aiCostTotal) };

  // credits: how much of the month is used, and by whom
  const cr = ledger.summary(plan.id);
  const byTeammate = Object.keys(cr.byEmployee || {}).map((k) => ({ id: k, name: EMP_NAME[k] || k, credits: cr.byEmployee[k] }))
    .sort((a, b) => b.credits - a.credits);
  const creditsLeftPct = cr.allowance ? Math.max(0, cr.balance) / cr.allowance : 1;

  const team = employees.getEmployees().map((e) => ({ id: e.id, name: e.name, role: e.role, enabled: !!e.enabled }));
  const teamOn = team.filter((e) => e.enabled).length;

  const growth = pctChange(leads30 + appts30, leadsPrev + apptsPrev);
  const activityTrend = pctChange(act14, actPrev14);

  // the verdict, with the reasons spelled out for the card
  const problems = [], wins = [];
  if (cr.allowance && creditsLeftPct < 0.1) problems.push("Almost out of credits");
  else if (cr.allowance && creditsLeftPct < 0.25) problems.push("Credits running low");
  if (ghlInfo && ghlInfo.configured && !ghlInfo.connected) problems.push("Publishing is broken");
  if (u.planStatus === "paused" || u.planStatus === "cancelled") problems.push("Subscription " + u.planStatus);
  if (actPrev14 >= 5 && activityTrend <= -40) problems.push("Activity dropped " + Math.abs(activityTrend) + "%");
  if (bud.exhausted) problems.push("Hit their AI spend cap");
  if (growth >= 20 && leads30 + appts30 >= 3) wins.push("Enquiries and bookings up " + growth + "%");
  if (posts30 >= 4) wins.push(posts30 + " posts published this month");
  if (won) wins.push(won + " customers won");

  let status;
  if (u.disabled) status = "unused";
  else if (problems.length) status = "needs-help";
  // setup itself logs activity, so "unused" means no real work and no credits spent
  else if (cr.used === 0 && leads30 + appts30 + posts30 + chats30 === 0) status = "unused";
  else if (wins.length && act7 > 0) status = "thriving";
  else status = "good";

  // 0–100 for sorting "best doing"
  const score = Math.max(0, Math.min(100, Math.round(
    40 + Math.min(30, growth / 2) + Math.min(20, act14) + teamOn * 2 - problems.length * 20 - (status === "unused" ? 40 : 0))));

  return {
    status, score, problems, wins,
    money: { revenue, aiCost, profit, lifetime, planPrice: plan.priceAUD, costByKind, cap: bud.cap, capUsedPct: bud.percent },
    credits: { balance: cr.balance, allowance: cr.allowance, used: cr.used, percentUsed: cr.percentUsed, resetsAt: cr.resetsAt, byTeammate },
    growth: { pct: growth, leads30, leadsPrev, appts30, apptsPrev, posts30, postsPrev, chats30, chatsPrev, won, totalLeads: leads.length },
    activity: { last7: act7, trendPct: activityTrend, lastActive, series, daily },
    team, teamOn,
    recent: activity.slice().sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 8).map((a) => ({ at: a.at, message: a.message, type: a.type })),
  };
}

/** HQ actions on a customer's account. Call inside tenant.run(accountId). */
function manage(action, body) {
  if (action === "bonus") {
    const n = Math.round(Number(body.credits));
    if (!(n > 0 && n <= 100000)) throw Object.assign(new Error("Give between 1 and 100,000 credits."), { status: 400 });
    ledger.grantBonus({ credits: n, reason: body.reason || "Bonus from HarperLinks", key: "hq-bonus-" + Date.now() });
    store.logActivity("system", `HarperLinks added ${n.toLocaleString("en-AU")} bonus credits`);
    return { ok: true };
  }
  if (action === "cap") {
    const cap = Number(body.cap);
    if (!(cap >= 0 && cap <= 5000)) throw Object.assign(new Error("Cap must be between A$0 and A$5,000."), { status: 400 });
    budget.setConfig({ monthlyCapAUD: cap });
    return { ok: true };
  }
  if (action === "teammate") {
    const id = String(body.id || "");
    if (!employees.DEFINITIONS.some((d) => d.id === id)) throw Object.assign(new Error("Unknown teammate."), { status: 400 });
    employees.updateEmployee(id, { enabled: !!body.enabled });
    return { ok: true };
  }
  throw Object.assign(new Error("Unknown action."), { status: 400 });
}

module.exports = { forAccount, manage };

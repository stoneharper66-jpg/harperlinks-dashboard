// Minimum terms: spotting a cancellation inside the term (Terms section 6).
const test = require("node:test");
const assert = require("node:assert");
const mt = require("../src/min-term");

const D = 86400;
const start = Math.floor(Date.UTC(2027, 0, 10) / 1000);   // first payment, 10 Jan 2027
const sub = (extra) => Object.assign({ trial_end: start, start_date: start - 7 * D, metadata: { plan: "business", min_term_months: "4" },
  items: { data: [{ price: { unit_amount: 49900 } }] } }, extra);

test("the term starts at the first payment and runs the plan's months", () => {
  const t = mt.term(sub());
  assert.strictEqual(t.months, 4);
  assert.strictEqual(new Date(t.end * 1000).toISOString().slice(0, 10), "2027-05-10");
});

test("cancelling in month 2 of 4 leaves 2 months owed", () => {
  const e = mt.earlyCancel(sub({ ended_at: start + 40 * D }));
  assert.strictEqual(e.paidMonths, 2);
  assert.strictEqual(e.owedMonths, 2);
  assert.strictEqual(e.owedAUD, 998);
});

test("no money owed when cancelled in the free trial, after the term, or on Starter", () => {
  assert.strictEqual(mt.earlyCancel(sub({ ended_at: start - 2 * D })), null);
  assert.strictEqual(mt.earlyCancel(sub({ ended_at: start + 130 * D })), null);
  assert.strictEqual(mt.earlyCancel(sub({ ended_at: start + 10 * D, metadata: { plan: "starter", min_term_months: "1" } })), null);
});

test("old payment links without metadata fall back to the plan's rules", () => {
  const e = mt.earlyCancel({ trial_end: start, ended_at: start + 5 * D, metadata: {} }, "enterprise");
  assert.strictEqual(e.termMonths, 12);
  assert.strictEqual(e.owedMonths, 11);
  assert.strictEqual(e.monthlyAUD, 999);
});

test("month maths copes with the 31st", () => {
  const jan31 = Math.floor(Date.UTC(2027, 0, 31) / 1000);
  assert.strictEqual(new Date(mt.addMonths(jan31, 1) * 1000).toISOString().slice(0, 10), "2027-02-28");
});
